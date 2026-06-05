# Installing Lumina (step-by-step)

Lumina runs **inside Claude Code** (Anthropic's AI coding tool). It is not a standalone `.exe` —
think of it like an extension. Once Claude Code is installed, adding Lumina is **two commands**.

No file downloading, no unzipping, no `npm install`. Follow these steps in order.

---

## Step 1 — Install Claude Code (one time)

If you don't already have it, install Claude Code from Anthropic:
👉 https://claude.com/claude-code

Open it once and sign in. When you can type a message to Claude in a terminal or the app, you're ready.

## Step 2 — Add the Lumina marketplace

In Claude Code, paste this and press Enter:

```
/plugin marketplace add https://github.com/tapascodespace/claude-plugin.git
```

This tells Claude Code where to find Lumina. (It reads the marketplace listing from the GitHub repo —
nothing is permanently installed yet.)

## Step 3 — Install the plugin

```
/plugin install lumina
```

That's it. Lumina's skills, the build agent, and its tools are now available. You'll see commands
like `/lumina:new-game` become usable.

## Step 4 — (Optional) add AI asset keys

Lumina can generate 3D models and sound effects, which needs free/paid API keys. When you install,
Claude Code will offer to set these — or you can skip and add them later:

- **MESHY_API_KEY** or **TRIPO_API_KEY** — for AI 3D models (https://www.meshy.ai / https://www.tripo3d.ai)
- **ELEVENLABS_API_KEY** — for AI sound effects (https://elevenlabs.io)

Without keys, Lumina still works — it just uses simple placeholder shapes instead of generated art.

---

## What you need on your computer for it to actually build games

Lumina drives a game engine, so you also need the engine itself open while you work:

| For | You need | Notes |
|-----|----------|-------|
| **Any AI asset generation** | [Node.js 18+](https://nodejs.org) | Free. Install once; Lumina's asset tool needs it. |
| **Unity games** (supported now) | [Unity](https://unity.com/download) (current LTS) + the [unity-mcp](https://github.com/CoplayDev/unity-mcp) package in your project, with the Unity Editor **open** | The plugin only controls Unity while the Editor is running. |
| **Unreal games** (coming in v1) | Unreal Engine 5 + an Unreal MCP plugin | Not in this MVP yet. |

When you start a session, Lumina runs a quick **doctor check** and tells you in plain language if
anything above is missing and how to fix it. So you don't have to memorize this table — just start
and follow what it says.

## First thing to try

With a Unity project open, type:

```
/lumina:new-game a 3D collect-the-coins prototype
```

Lumina will ask a couple of quick questions, show you a one-page plan to approve, then build it.

---

## Troubleshooting

- **"command not found" for `/plugin`** → You're not in Claude Code, or it's an older version.
  Update Claude Code.
- **The marketplace add didn't find Lumina** → Re-run the full URL exactly:
  `/plugin marketplace add https://github.com/tapascodespace/claude-plugin.git`
- **Asset generation says "no provider configured"** → You haven't added an API key (Step 4). That's
  optional; everything else still works.
- **Unity commands do nothing** → Make sure the Unity Editor is open with the unity-mcp package
  installed. The doctor message at session start will confirm.
