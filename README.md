# Loadout

**Equip your skills.** Stop memorizing skill names: Loadout docks beside your Claude Code chat with your session dashboard on top and every installed skill below. Search them, star your favorites, see what you use most, and switch skills on with one click.

![Loadout docked beside a Claude Code chat](docs/loadout.png)

```
MCP      Roblox ✗ · Notion ✓
Model    Opus:medium
Context  14%  Cache 97%
Timer    56:01
Usage    16% session · 63% week
PWD      GitHub  Git main*

[ Search name or description          ]
[ All ] [ ★ ] [ Recent ] [ Most used ]
1 on · uncheck all

▾ mattpocock-skills (39)
[/] ★ mattpocock-skills:grilling ▾ 23× · 2d
      Grill the user relentlessly about
      a plan, decision, or idea...
[ ] ☆ mattpocock-skills:tdd ▸
▸ Personal (40)
```

## Why you'll like it

- **Every skill in one place.** Your own, plugin and built-in skills, grouped by where they come from. No more typing `/` and guessing.
- **Switch skills on with a click.** Check `[ ]` → `[/]` and Claude loads that skill and follows it for the rest of the session. Uncheck it and Claude is told to stop.
- **Find anything fast.** The search box matches skill names *and* descriptions.
- **Favorites, Recent, Most used.** Star the skills you love. The Recent and Most used tabs fill themselves as you work, and can be pre-filled from your past sessions.
- **Know what a skill does before you use it.** Click `▸` to read its description in place.
- **Your dashboard, always visible.** MCP connections, model, context, prompt-cache countdown, and plan usage, color-coded green, yellow and red, without crowding the bar under your prompt.

![The Most used tab: your top skills with use counts and time since last use](docs/most-used.png)

## Install

In Claude Code:

```
/plugin install loadout --marketplace Aspect-621/Loadout
```

Answer `y` to add the marketplace, pick a scope, then start a new session.

Or run it from a local copy:

```
git clone https://github.com/Aspect-621/Loadout
claude --plugin-dir ./Loadout
```

To load a local copy in every session, add it to `~/.claude/settings.json`:

```json
"env": { "CLAUDE_CODE_PLUGIN_DIRS": "/path/to/Loadout" }
```

### Optional: a keyboard shortcut

Add this to the `Chat` bindings in `~/.claude/keybindings.json`:

```json
"ctrl+alt+s": "command:loadout"
```

### Optional: fill Recent and Most used from your history

```
python scripts/backfill.py
```

It reads your past sessions in `~/.claude/projects` (on your machine only) and writes `~/.claude/loadout/usage-seed.json`. The next session merges the counts in once.

### Optional: dashboard numbers

The MCP row works out of the box. The other rows (model, context, cache timer, usage, folder, git) come from your **status line script**. Add this after it has worked out its values, so it also writes them where the panel can read them:

```bash
mkdir -p "$HOME/.claude/loadout"
jq -n --arg model "$model" --arg effort "$effort" --arg ctx "$ctx" --arg cache "$cache" \
  --arg warm "$warm" --arg exp "$exp" --arg sess "$sess" --arg week "$week" --arg dir "$dir" \
  --arg git "${branch:+$branch$dirty}" \
  '{model:$model, effort:$effort, ctx:$ctx, cache:$cache, cold:($warm=="cold"), expiresAt:$exp,
    session:$sess, week:$week, dir:$dir, git:$git}' > "$HOME/.claude/loadout/$session_id.json"
```

`$session_id` is the status line input's `session_id`. Until the file exists, the panel shows "Waiting for the status line's numbers...".

## Use it

| To | Do |
|---|---|
| Open or close the panel | `/loadout`, or `Ctrl+Alt+S` if you added the shortcut |
| Switch a skill on for this session | Click `[ ]` so it shows `[/]` |
| Switch everything off | Click **uncheck all** |
| Read what a skill does | Click `▸` (click `▾` to hide it) |
| Favorite a skill | Click `☆` so it shows `★`; see them all in the **★** tab |
| Find a skill | Type in the search box (name or description) |
| See your habits | **Recent** and **Most used** tabs (top 10, with `uses × · time since last use`) |
| Fold a group you never use | Click its heading in **All** |

- **Mouse or keyboard:** clicks reach the panel in Claude Code's fullscreen terminal layout. Otherwise move the focus to the panel and use Tab, the arrow keys and Enter.
- **Where it sits:** in Claude Code's fullscreen layout it docks beside the chat when the terminal is about 110+ columns wide. Otherwise it opens above your prompt, about a third of the screen tall, and Claude Code may hide it while Claude is working. If Claude Code doesn't draw it, `/loadout` tells you why.
- **The bar under the prompt** hides while the panel is shown, since the panel has the same numbers, and comes back when you close it.
- **Kept between sessions:** favorites, folded groups, usage counts, and whether the panel was open.
- **Reset every session:** checked skills, search, tab, open descriptions.

## Good to know

- Unchecking a skill tells Claude to stop following it, but can't erase what Claude has already read in this conversation.
- A skill set to `disable-model-invocation` can't be loaded by Claude, so checking it does nothing. Type `/name` for those.
- MCP servers shown in the dashboard: edit `hooks/servers.ts`.
- Everything stays on your machine: no network calls, no telemetry.

## Develop

```
claude plugin validate .
claude plugin test .
python scripts/backfill.py --selftest
```
