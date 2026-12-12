import { Box, Text, useApp, useInput, useStdout } from "ink";
import React, { useEffect, useRef, useState } from "react";
import type { App } from "../application/bootstrap/create-app.ts";
import type { Item } from "./items.ts";
import { palette } from "./palette.ts";
import {
  type HistoryItem,
  type SlashContext,
  runSlashCommand,
} from "./slash.ts";
import { selectVisible } from "./viewport.ts";

function Spinner({ active }: { active: boolean }) {
  const [frame, setFrame] = useState(0);
  const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setFrame((f) => (f + 1) % frames.length), 80);
    return () => clearInterval(id);
  }, [active]);
  if (!active) return null;
  return <Text color="yellow">{frames[frame]} </Text>;
}

function deleteWord(s: string): string {
  if (!s) return s;
  let end = s.length;
  while (end > 0 && s[end - 1] === " ") end--;
  let start = end;
  while (
    start > 0 &&
    s[start - 1] !== " " &&
    s[start - 1] !== "/" &&
    s[start - 1] !== "-"
  )
    start--;
  return s.slice(0, start);
}

function uid() {
  return Math.random().toString(36).slice(2, 8);
}

type Mode = "plan" | "agent";
type PendingPerm = {
  toolName: string;
  toolCallId: string;
  input: unknown;
  mode: Mode;
  resolve: (v: "allow" | "deny" | "always") => void;
};

function historyItems(entries: HistoryItem[]): Item[] {
  return entries.slice(-60).map((entry): Item => {
    const id = uid();
    if (entry.kind === "tool") return { ...entry, id, status: "done" };
    if (entry.kind === "agent") return { ...entry, id, streaming: false };
    return { ...entry, id };
  });
}

export function AppUI({
  app,
  initialSessionId,
  initialHistory = [],
}: { app: App; initialSessionId?: string; initialHistory?: HistoryItem[] }) {
  const { exit } = useApp();
  const { stdout } = useStdout();
  const term = stdout as unknown as { rows?: number; columns?: number };
  const height = term?.rows ?? 32;
  const termWidth = term?.columns ?? 80;
  const [sessionId, setSessionId] = useState<string | undefined>(
    initialSessionId,
  );
  const [input, setInput] = useState("");
  const [cursorOn, setCursorOn] = useState(true);
  const hasKey = Boolean(app.config.model.apiKey);
  const [items, setItems] = useState<Item[]>(() => {
    const base: Item[] = [
      {
        id: "welcome",
        kind: "system",
        text: "Welcome to Shikumi  •  /settings for preferences  •  / for commands",
      },
    ];
    if (!hasKey)
      base.push({
        id: "byok",
        kind: "system",
        text: "BYOK: No API key — using Mock (demo). Run `shikumi setup` or set OPENAI_API_KEY / GROQ_API_KEY / .shikumi/config.json for real LLM.",
      });
    return [...base, ...historyItems(initialHistory)];
  });
  const [busy, setBusy] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);
  const [scrollOffset, setScrollOffset] = useState(0);
  const [mode, setMode] = useState<Mode>("plan");
  const [pendingPerm, setPendingPerm] = useState<PendingPerm | null>(null);
  const [modeToast, setModeToast] = useState<string | null>(null);
  const [slashIndex, setSlashIndex] = useState(0);
  const modeToastRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const allowedAlwaysRef = useRef<Set<string>>(new Set());
  const flushTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeAgentIdRef = useRef<string | null>(null);
  const modeRef = useRef<Mode>(mode);
  const itemsRef = useRef<Item[]>(items);
  const scrollOffsetRef = useRef<number>(scrollOffset);
  const queuedItemsRef = useRef<Item[]>([]);
  const queuedFlushRef = useRef<string>("");
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);
  useEffect(() => {
    scrollOffsetRef.current = scrollOffset;
  }, [scrollOffset]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset palette selection whenever the input text changes
  useEffect(() => {
    setSlashIndex(0);
  }, [input]);

  const flashModeToast = (nm: Mode, suffix = "") => {
    if (modeToastRef.current) clearTimeout(modeToastRef.current);
    setModeToast(`↦ ${nm.toUpperCase()}${suffix}`);
    modeToastRef.current = setTimeout(() => setModeToast(null), 1500);
  };

  const changeMode = (next: Mode, suffix = "") => {
    modeRef.current = next;
    setMode(next);
    flashModeToast(next, suffix);
  };

  // Slash-command palette derivation.
  const slashOpen = input.startsWith("/") && !busy && !pendingPerm;
  const slashMatches = slashOpen ? palette(input, app, mode) : [];
  const slashSelected = slashMatches[slashIndex] ?? slashMatches[0];
  const pageSize = Math.max(1, Math.min(8, height - 19));
  const pageStart = Math.max(
    0,
    slashMatches.indexOf(slashSelected) - pageSize + 1,
  );
  const page = slashMatches.slice(pageStart, pageStart + pageSize);
  const pickingModel = /^\/model\s/i.test(input);
  const settings = /^\/settings\s/i.test(input);

  useEffect(() => {
    const id = setInterval(() => setCursorOn((v) => !v), 530);
    return () => clearInterval(id);
  }, []);

  const flushQueued = () => {
    if (queuedItemsRef.current.length === 0 && !queuedFlushRef.current) return;
    const toAdd = queuedItemsRef.current;
    queuedItemsRef.current = [];
    if (toAdd.length) {
      setItems((a) => [...a.slice(-120), ...toAdd.slice(-120)].slice(-120));
    }
    flushBufferedText();
  };
  const flushBufferedText = () => {
    const delta = queuedFlushRef.current;
    queuedFlushRef.current = "";
    const id = activeAgentIdRef.current;
    if (!delta || !id) return;
    const append = (x: Item): Item =>
      x.id === id && x.kind === "agent" ? { ...x, text: x.text + delta } : x;
    queuedItemsRef.current = queuedItemsRef.current.map(append);
    setItems((items) => items.map(append));
  };
  const push = (it: Item) => {
    if (scrollOffsetRef.current > 0) {
      queuedItemsRef.current.push(it);
      return;
    }
    setItems((a) => [...a.slice(-120), it]);
  };
  const update = (id: string, patch: Partial<Item>) => {
    // The item may live in the queued (hidden while scrolled) list or in the
    // visible list depending on when it was created — patch both so tool
    // status updates are never lost while scrolled up.
    queuedItemsRef.current = queuedItemsRef.current.map((x) =>
      x.id === id ? ({ ...x, ...patch } as Item) : x,
    );
    setItems((a) =>
      a.map((x) => (x.id === id ? ({ ...x, ...patch } as Item) : x)),
    );
  };

  useEffect(() => {
    const max = Math.max(0, items.length - 1);
    if (scrollOffset > max) setScrollOffset(max);
  }, [items.length, scrollOffset]);

  const flushPending = () => {
    if (scrollOffsetRef.current === 0) flushBufferedText();
  };
  const scheduleFlush = () => {
    if (flushTimeoutRef.current) return;
    flushTimeoutRef.current = setTimeout(() => {
      flushTimeoutRef.current = null;
      flushPending();
    }, 32);
  };
  useEffect(() => {
    return () => {
      if (flushTimeoutRef.current) clearTimeout(flushTimeoutRef.current);
      if (modeToastRef.current) clearTimeout(modeToastRef.current);
    };
  }, []);

  useEffect(() => {
    app.agentLoop.setInteractionHandlers(
      () => modeRef.current,
      async (toolName, toolCallId, toolInput, m) => {
        const grant = `${m}:${toolName}`;
        if (allowedAlwaysRef.current.has(grant)) return "allow";
        return await new Promise<"allow" | "deny" | "always">((resolve) => {
          setPendingPerm({
            toolName,
            toolCallId,
            input: toolInput,
            mode: m as Mode,
            resolve,
          });
        }).then((v) => {
          if (v === "always") allowedAlwaysRef.current.add(grant);
          setPendingPerm(null);
          return v === "always" ? "allow" : v;
        });
      },
    );
  }, [app.agentLoop]);

  useInput((inputStr, key) => {
    if (key.ctrl && inputStr === "c") {
      app.shutdown().finally(() => exit());
      return;
    }
    if (pendingPerm) {
      const ch = inputStr.toLowerCase();
      if (ch === "y") {
        pendingPerm.resolve("allow");
        return;
      }
      if (ch === "n" || key.escape) {
        pendingPerm.resolve("deny");
        return;
      }
      if (ch === "a") {
        pendingPerm.resolve("always");
        return;
      }
      if (key.tab) {
        changeMode(modeRef.current === "plan" ? "agent" : "plan", " + allow");
        pendingPerm.resolve("allow");
        return;
      }
      return;
    }
    if (slashOpen) {
      if (key.upArrow) {
        if (slashMatches.length)
          setSlashIndex(
            (i) => (i + slashMatches.length - 1) % slashMatches.length,
          );
        return;
      }
      if (key.downArrow) {
        if (slashMatches.length)
          setSlashIndex((i) => (i + 1) % slashMatches.length);
        return;
      }
      if (key.tab) {
        if (slashSelected) setInput(`${slashSelected.command} `);
        return;
      }
      if (key.return) {
        if (slashSelected) handleSlash(slashSelected.command);
        else if (!settings && !pickingModel) handleSlash(input);
        return;
      }
    }
    if (key.tab) {
      changeMode(modeRef.current === "plan" ? "agent" : "plan");
      return;
    }
    if (key.upArrow) {
      setScrollOffset((s) => {
        const max = Math.max(0, itemsRef.current.length - 1);
        return Math.min(s + 1, max);
      });
      return;
    }
    if (key.downArrow) {
      setScrollOffset((s) => {
        const ns = Math.max(0, s - 1);
        if (ns === 0) setTimeout(flushQueued, 0);
        return ns;
      });
      return;
    }
    if (key.pageUp) {
      setScrollOffset((s) => {
        const max = Math.max(0, itemsRef.current.length - 1);
        return Math.min(s + 5, max);
      });
      return;
    }
    if (key.pageDown) {
      setScrollOffset((s) => {
        const ns = Math.max(0, s - 5);
        if (ns === 0) setTimeout(flushQueued, 0);
        return ns;
      });
      return;
    }
    if (busy) return;

    if (key.return) {
      if (input.trim()) handleSubmit(input);
      return;
    }
    if (key.ctrl && inputStr === "u") {
      setInput("");
      return;
    }
    if (
      (key.ctrl && inputStr === "w") ||
      (key.ctrl && key.backspace) ||
      (key.meta && key.backspace)
    ) {
      setInput((s) => deleteWord(s));
      return;
    }
    if (key.backspace || key.delete) {
      setInput((s) => s.slice(0, -1));
      return;
    }
    if (key.escape) {
      setInput("");
      return;
    }
    if (key.leftArrow || key.rightArrow) return;
    if (!key.ctrl && !key.meta && inputStr) {
      setInput((s) => s + inputStr);
    }
  });

  const renderHistory = (entries: HistoryItem[]) => {
    setScrollOffset(0);
    scrollOffsetRef.current = 0;
    queuedItemsRef.current = [];
    queuedFlushRef.current = "";
    setItems(historyItems(entries));
  };

  const clearView = () => {
    setScrollOffset(0);
    scrollOffsetRef.current = 0;
    queuedItemsRef.current = [];
    queuedFlushRef.current = "";
    setItems([]);
  };

  async function handleSlash(text: string) {
    setInput("");
    setSlashIndex(0);
    if (scrollOffsetRef.current) {
      scrollOffsetRef.current = 0;
      setScrollOffset(0);
      flushQueued();
    }
    setBusy(true);
    try {
      const ctx: SlashContext = {
        app,
        sessionId,
        setSessionId,
        say: (t, kind = "system") => {
          if (kind === "user") push({ id: uid(), kind: "user", text: t });
          else if (kind === "agent")
            push({ id: uid(), kind: "agent", text: t, streaming: false });
          else push({ id: uid(), kind: "system", text: t });
        },
        renderHistory,
        clear: clearView,
        getMode: () => modeRef.current,
        setMode: changeMode,
        openMenu: (menu) => setInput(`/${menu} `),
        exit: () => {
          app.shutdown().finally(() => exit());
        },
      };
      await runSlashCommand(text, ctx);
    } catch (e) {
      push({
        id: uid(),
        kind: "system",
        text: `Error: ${(e as Error).message}`,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(value: string) {
    if (!value.trim() || busy) return;
    setInput("");
    push({ id: uid(), kind: "user", text: value });
    setBusy(true);
    let activeToolId: string | undefined;
    let hasText = false;
    let activeAgentId: string | null = null;
    queuedFlushRef.current = "";
    if (flushTimeoutRef.current) {
      clearTimeout(flushTimeoutRef.current);
      flushTimeoutRef.current = null;
    }
    try {
      let sid = sessionId;
      if (!sid) {
        const s = await app.sessionManager.create(
          app.workspaceRoot,
          app.workspaceRoot,
        );
        sid = s.id;
        setSessionId(sid);
        push({
          id: uid(),
          kind: "system",
          text: `session ${sid.slice(0, 8)} • ${app.config.model.provider}/${app.config.model.name}`,
        });
      } else {
        await app.preloadSession(sid);
      }
      for await (const ev of app.agentLoop.run(sid, value)) {
        switch (ev.type) {
          case "model.started": {
            const id = uid();
            hasText = false;
            activeAgentId = id;
            activeAgentIdRef.current = id;
            setStreamingId(id);
            push({ id, kind: "agent", text: "", streaming: true });
            break;
          }
          case "model.text.delta": {
            if (activeAgentId) {
              if (ev.delta) hasText = true;
              queuedFlushRef.current += ev.delta;
              scheduleFlush();
            }
            break;
          }
          case "model.completed": {
            if (flushTimeoutRef.current) {
              clearTimeout(flushTimeoutRef.current);
              flushTimeoutRef.current = null;
            }
            if (activeAgentId) {
              // The final content includes any deltas buffered during scrollback.
              queuedFlushRef.current = "";
              update(activeAgentId, { text: ev.content, streaming: false });
              setStreamingId(null);
            } else if (ev.content) {
              push({
                id: uid(),
                kind: "agent",
                text: ev.content,
                streaming: false,
              });
            }
            activeAgentId = null;
            activeAgentIdRef.current = null;
            break;
          }
          case "tool.started":
            activeToolId = uid();
            push({
              id: activeToolId,
              kind: "tool",
              name: ev.toolName,
              status: "running",
              detail: "",
            });
            break;
          case "tool.completed":
            if (activeToolId)
              update(activeToolId, {
                status: "done",
                detail: String(ev.result).slice(0, 600),
              });
            activeToolId = undefined;
            break;
          case "tool.failed":
            if (activeToolId)
              update(activeToolId, {
                status: "error",
                detail: ev.error.slice(0, 600),
              });
            activeToolId = undefined;
            break;
          case "permission.requested":
            push({
              id: uid(),
              kind: "system",
              text: `⚑ permission needed: ${ev.toolName} ${JSON.stringify(ev.input).slice(0, 200)} in ${ev.mode}`,
            });
            break;
          case "permission.decided":
            push({
              id: uid(),
              kind: "system",
              text: `→ ${ev.toolName}: ${ev.decision}`,
            });
            break;
          case "run.failed": {
            if (flushTimeoutRef.current) {
              clearTimeout(flushTimeoutRef.current);
              flushTimeoutRef.current = null;
            }
            const hint = /404|model_not_found|model_decommissioned/i.test(
              ev.error,
            )
              ? "  Use /model to choose another model."
              : "";
            push({ id: uid(), kind: "system", text: `✗ ${ev.error}${hint}` });
            if (activeAgentId && !hasText) {
              const failedId = activeAgentId;
              queuedItemsRef.current = queuedItemsRef.current.filter(
                (item) => item.id !== failedId,
              );
              setItems((items) => items.filter((item) => item.id !== failedId));
            } else if (activeAgentId) {
              flushBufferedText();
              update(activeAgentId, { streaming: false });
            }
            setStreamingId(null);
            activeAgentIdRef.current = null;
            break;
          }
          default:
            break;
        }
      }
    } catch (e) {
      push({
        id: uid(),
        kind: "system",
        text: `Error: ${(e as Error).message}`,
      });
    } finally {
      if (flushTimeoutRef.current) {
        clearTimeout(flushTimeoutRef.current);
        flushTimeoutRef.current = null;
      }
      flushBufferedText();
      setBusy(false);
      setStreamingId(null);
      activeAgentIdRef.current = null;
    }
  }

  // Row-budgeted window: fill from the newest item backwards so total rendered
  // rows stay within the terminal. Counting items (not rows) let a single long
  // answer overflow the screen, and every repaint then scrolled = shaking.
  const visible = (() => {
    let reserved = 13; // header(3) + input(3) + footer(1) + margins/slack(6)
    if (modeToast) reserved += 2;
    if (scrollOffset > 0) reserved += 2;
    if (pendingPerm) reserved += 8;
    if (slashOpen) reserved += Math.max(1, page.length) + 4;
    if (busy && !streamingId) reserved += 1;
    const budget = Math.max(1, height - reserved);
    if (slashOpen && budget < 4) return [];
    return selectVisible(items, {
      termWidth,
      budget,
      scrollOffset,
    });
  })();

  return (
    <Box flexDirection="column" paddingX={1}>
      <Box
        borderStyle="round"
        borderColor="cyan"
        paddingX={1}
        justifyContent="space-between"
      >
        <Text bold color="cyan">
          ⬢ Shikumi
        </Text>
        <Text color="white" wrap="truncate-end">
          {app.config.model.provider}/{app.config.model.name} ·{" "}
          {sessionId ? sessionId.slice(0, 8) : "new session"} ·{" "}
          {busy
            ? "working"
            : app.modelProvider.name === "mock"
              ? "demo"
              : "ready"}
        </Text>
      </Box>

      {modeToast ? (
        <Box marginTop={1}>
          <Text color={mode === "plan" ? "yellow" : "green"} bold>
            {" "}
            ── {modeToast} ──
          </Text>
        </Box>
      ) : null}
      {scrollOffset > 0 ? (
        <Box marginTop={1}>
          <Text color="yellow" dimColor>
            {" "}
            ── ▲ scrolled up {scrollOffset} · ↓/PgDn to bottom · new messages
            hidden ──
          </Text>
        </Box>
      ) : null}
      <Box
        flexDirection="column"
        marginTop={1}
        overflow="hidden"
        maxHeight={
          slashOpen
            ? Math.max(0, height - page.length - 17 - (modeToast ? 2 : 0))
            : undefined
        }
      >
        {visible.map((it) => {
          if (it.kind === "system")
            return (
              <Text
                key={it.id}
                color={it.text.startsWith("✗") ? "redBright" : "white"}
              >
                ─ {it.text}
              </Text>
            );
          if (it.kind === "user")
            return (
              <Box
                key={it.id}
                flexDirection="column"
                borderStyle="single"
                borderColor="cyanBright"
                paddingX={1}
              >
                <Text bold color="cyanBright">
                  ▶ You
                </Text>
                <Text color="white">{it.text}</Text>
              </Box>
            );
          if (it.kind === "agent")
            return (
              <Box
                key={it.id}
                flexDirection="column"
                borderStyle="round"
                borderColor={it.streaming ? "yellow" : "green"}
                paddingX={1}
              >
                <Box gap={1}>
                  {it.streaming ? (
                    <Spinner active />
                  ) : (
                    <Text color="green">●</Text>
                  )}
                  <Text bold color={it.streaming ? "yellow" : "green"}>
                    {it.streaming ? "Shikumi is thinking…" : "Shikumi"}
                  </Text>
                </Box>
                {it.text ? (
                  <Text color="white">{it.text}</Text>
                ) : it.streaming ? (
                  <Text color="gray" dimColor>
                    streaming…
                  </Text>
                ) : null}
              </Box>
            );
          if (it.kind === "tool") {
            const color =
              it.status === "running"
                ? "yellow"
                : it.status === "done"
                  ? "green"
                  : "red";
            const icon =
              it.status === "running" ? "◐" : it.status === "done" ? "✓" : "✗";
            return (
              <Box key={it.id} flexDirection="column" paddingLeft={2}>
                <Box gap={1}>
                  <Text color={color as never}>
                    {icon} {it.name}
                  </Text>
                  <Text color="gray" dimColor>
                    {it.status}
                  </Text>
                </Box>
                {it.detail ? (
                  <Text color="gray">{it.detail.slice(0, 700)}</Text>
                ) : null}
              </Box>
            );
          }
          return null;
        })}
        {busy && !streamingId ? (
          <Box paddingLeft={2}>
            <Spinner active />
            <Text color="yellow"> running tools…</Text>
          </Box>
        ) : null}
      </Box>

      {pendingPerm ? (
        <Box
          marginTop={1}
          borderStyle="double"
          borderColor="yellow"
          paddingX={1}
          flexDirection="column"
        >
          <Text bold color="yellow">
            ⚑ Permission required ({pendingPerm.mode})
          </Text>
          <Text color="white">
            Allow{" "}
            <Text bold color="yellow">
              {pendingPerm.toolName}
            </Text>{" "}
            ?
          </Text>
          <Text color="gray" dimColor>
            {JSON.stringify(pendingPerm.input).slice(0, 300)}
          </Text>
          <Text color="yellow">
            {" "}
            y = allow once · n/Esc = deny · a = always allow{" "}
            {pendingPerm.toolName} · Tab switch mode & allow
          </Text>
        </Box>
      ) : null}
      {slashOpen ? (
        <Box
          marginTop={1}
          borderStyle="single"
          borderColor="cyan"
          paddingX={1}
          flexDirection="column"
        >
          <Text color="cyan" bold wrap="truncate-end">
            {pickingModel ? "Choose model" : settings ? "Settings" : "Commands"}
            {slashSelected
              ? `   ${slashMatches.indexOf(slashSelected) + 1}/${slashMatches.length}`
              : ""}
            {pickingModel ? "   ·   applies until exit" : ""}
          </Text>
          {page.length === 0 ? (
            <Text color="yellow" wrap="truncate-end">
              {pickingModel
                ? "Use /model <provider> <model ID>"
                : "No matches · Esc to close"}
            </Text>
          ) : (
            page.map((choice) => {
              const selected = slashSelected === choice;
              return (
                <Text
                  key={choice.command}
                  wrap="truncate-end"
                  color={selected ? "cyanBright" : "white"}
                  bold={selected}
                >
                  {selected ? "▸ " : "  "}
                  {choice.label}
                  {choice.detail ? (
                    <Text
                      color={
                        choice.detail === "current"
                          ? "green"
                          : choice.detail === "key required"
                            ? "yellow"
                            : selected
                              ? "cyan"
                              : "gray"
                      }
                    >
                      {" "}
                      · {choice.detail}
                    </Text>
                  ) : null}
                </Text>
              );
            })
          )}
          <Text color="white" wrap="truncate-end">
            ↑/↓ select · Enter choose · Tab complete · Esc close
          </Text>
        </Box>
      ) : null}
      <Box
        marginTop={1}
        borderStyle="single"
        borderColor={
          pendingPerm ? "yellow" : mode === "plan" ? "yellow" : "green"
        }
        paddingX={1}
        justifyContent="space-between"
      >
        <Box flexGrow={1} gap={1}>
          <Text color={pendingPerm ? "yellow" : busy ? "yellow" : "cyan"} bold>
            {pendingPerm ? "⚑ " : busy ? "● " : "› "}
          </Text>
          <Text color={input ? "white" : "gray"}>
            {pendingPerm
              ? `Waiting for ${pendingPerm.toolName}… (y/n/a)`
              : input || (busy ? "working — please wait…" : "Ask something…")}
          </Text>
          {!busy && !pendingPerm ? (
            <Text color="cyan">{cursorOn ? "▌" : " "}</Text>
          ) : null}
        </Box>
        <Box gap={1}>
          <Text color="gray" dimColor>
            {slashOpen ? "↵ choose" : "↵ send"}
          </Text>
          <Text color={mode === "plan" ? "yellow" : "green"} bold>
            {mode === "plan" ? "◐ PLAN" : "● AGENT"}
          </Text>
          <Text color="gray" dimColor>
            Tab
          </Text>
        </Box>
      </Box>
      <Text color="gray" wrap="truncate-end">
        {" "}
        /settings • /model • Tab mode • Ctrl+C exit • PgUp/PgDn scroll
        {pendingPerm ? " • y/n/a permission" : ""}
        {sessionId ? ` • resume ${sessionId.slice(0, 8)}` : ""}
      </Text>
    </Box>
  );
}
