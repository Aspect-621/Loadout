"""One-time backfill of skill usage from past Claude Code transcripts.

Counts Skill tool calls and typed /commands in ~/.claude/projects/**/*.jsonl and writes
~/.claude/loadout/usage-seed.json as {name: {"count": n, "last": epoch_ms}}.
The Loadout plugin merges that file into its usage stats once, then ignores it.
Non-skill commands (/model, /plugin) are counted too; the panel only shows installed skills.

Run: python scripts/backfill.py        Self-check: python scripts/backfill.py --selftest
"""
import json
import re
import sys
from datetime import datetime
from pathlib import Path

COMMAND = re.compile(r"<command-name>/?([^<\s]+)</command-name>")


def uses_in_line(line: str):
    """Yield (skill_name, epoch_ms) for each skill use recorded on one transcript line."""
    if '"Skill"' not in line and "<command-name>" not in line:
        return
    try:
        row = json.loads(line)
    except ValueError:
        return
    stamp = row.get("timestamp")
    ms = int(datetime.fromisoformat(stamp.replace("Z", "+00:00")).timestamp() * 1000) if stamp else 0
    content = (row.get("message") or {}).get("content")
    if row.get("type") == "assistant" and isinstance(content, list):
        for block in content:
            if block.get("type") == "tool_use" and block.get("name") == "Skill":
                name = (block.get("input") or {}).get("skill")
                if name:
                    yield name, ms
    elif row.get("type") == "user" and isinstance(content, str):
        # typed commands are plain-text prompts; tool results (lists) may only quote a command tag
        for name in COMMAND.findall(content):
            yield name, ms


def scan(root: Path) -> dict:
    stats: dict = {}
    for path in root.rglob("*.jsonl"):
        with open(path, encoding="utf-8", errors="replace") as f:
            for line in f:
                for name, ms in uses_in_line(line):
                    s = stats.setdefault(name, {"count": 0, "last": 0})
                    s["count"] += 1
                    s["last"] = max(s["last"], ms)
    return stats


def selftest():
    tool = json.dumps({"type": "assistant", "timestamp": "2026-11-20T10:00:00Z", "message": {"content": [
        {"type": "tool_use", "name": "Skill", "input": {"skill": "mattpocock-skills:grilling"}}]}})
    typed = json.dumps({"type": "user", "timestamp": "2026-11-21T10:00:00.000Z",
                        "message": {"content": "<command-name>/planner</command-name>"}})
    other = json.dumps({"type": "assistant", "message": {"content": [{"type": "tool_use", "name": "Bash", "input": {}}]}})
    assert list(uses_in_line(tool)) == [("mattpocock-skills:grilling", 1795168800000)]
    assert [n for n, _ in uses_in_line(typed)] == ["planner"]
    assert list(uses_in_line(other)) == []
    assert list(uses_in_line("not json \"Skill\"")) == []
    quoted = json.dumps({"type": "user", "message": {"content": [
        {"type": "tool_result", "content": "<command-name>/remote-control</command-name>"}]}})
    assert list(uses_in_line(quoted)) == []
    print("selftest ok")


if __name__ == "__main__":
    if "--selftest" in sys.argv:
        selftest()
        sys.exit()
    home = Path.home() / ".claude"
    stats = scan(home / "projects")
    out = home / "loadout" / "usage-seed.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(stats, indent=1), encoding="utf-8")
    top = sorted(stats.items(), key=lambda kv: -kv[1]["count"])[:10]
    print(f"wrote {out}: {len(stats)} names; top: " + ", ".join(f"{n} {s['count']}" for n, s in top))
