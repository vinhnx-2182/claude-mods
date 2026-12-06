# claude-mods

Personal Claude Code mods, served as a local plugin marketplace (`local-mods`).

## usage-bar

A band above the prompt box showing plan usage and an effort switch:

- `session` and `weekly` bars from the 5-hour and 7-day rate-limit windows, with the time left until each resets.
- `effort` buttons (low → max); a press runs `/effort <level>`.

Needs a claude.ai Pro / Max / Ultra plan for the usage figures, and hooks enabled (`disableAllHooks` not `true`).

## Install

```
/plugin install usage-bar --marketplace vinhnx-2182/claude-mods
```

From a shell:

```
claude plugin install usage-bar --marketplace vinhnx-2182/claude-mods
```

The repository is private: the machine needs a GitHub credential (`gh auth login`, then `gh auth setup-git`).
