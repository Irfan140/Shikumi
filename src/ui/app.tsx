import { Box, Text, useApp, useInput, useStdout } from "ink";
import React, { useEffect, useMemo, useRef, useState } from "react";
import type { App } from "../application/bootstrap/create-app.ts";
import type { Item } from "./items.ts";
import { palette } from "./palette.ts";
import {
  type HistoryItem,
  type SlashContext,
  runSlashCommand,
} from "./slash.ts";
import { conversationRows } from "./viewport.ts";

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
  return entries.map((entry): Item => {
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
  const frozen = useRef<Item[] | null>(null);
  const scrollOffsetRef = useRef<number>(scrollOffset);
  const queuedItemsRef = useRef<Item[]>([]);
  const queuedFlushRef = useRef<string>("");
  useEffect(() => {
    if (!stdout.isTTY || process.env.TERM === "dumb") return;
    // SGR mouse reporting. Shift + drag retains native selection in xterm.
    stdout.write("\x1b[?1000h\x1b[?1006h");
    const restore = () => {
      stdout.write("\x1b[?1006l\x1b[?1000l");
    };
    process.once("exit", restore);
    return () => {
      process.off("exit", restore);
      restore();
    };
  }, [stdout]);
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
      setItems((a) => [...a, ...toAdd]);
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
    setItems((a) => [...a, it]);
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

  // Freeze the rows while reading history, including an in-flight reply.
  const shown = frozen.current ?? items;
  const rows = useMemo(
    () => conversationRows(shown, termWidth),
    [shown, termWidth],
  );
  // Header, conversation margin, input, footer and spare rows for tool status.
  const reserved =
    11 +
    (modeToast ? 2 : 0) +
    (pendingPerm ? 10 : 0) +
    (slashOpen ? Math.max(1, page.length) + 5 : 0);
  const budget = Math.max(1, height - reserved);
  const maxOffset = Math.max(0, rows.length - budget);
  const start = Math.max(0, maxOffset - scrollOffset);
  const visible = rows.slice(start, start + budget);

  const scrollBy = (amount: number) => {
    const next = Math.max(
      0,
      Math.min(
        maxOffset,
        Math.min(maxOffset, scrollOffsetRef.current) + amount,
      ),
    );
    if (next === scrollOffsetRef.current) return;
    frozen.current = next ? shown : null;
    scrollOffsetRef.current = next;
    setScrollOffset(next);
    if (!next) flushQueued();
  };

  useInput((inputStr, key) => {
    // Ink strips the first Escape byte. Multiple wheel ticks may arrive together.
    if (/^\[<\d+;\d+;\d+[Mm]/.test(inputStr)) {
      let lines = 0;
      for (const event of inputStr.matchAll(/\[<(\d+);\d+;\d+M/g)) {
        const button = Number(event[1]);
        if (button === 64) lines += 3;
        if (button === 65) lines -= 3;
      }
      if (lines && !slashOpen && !pendingPerm) scrollBy(lines);
      return;
    }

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
    if (key.upArrow || key.downArrow || key.pageUp || key.pageDown) {
      const step = key.pageUp || key.pageDown ? Math.max(1, budget - 1) : 1;
      scrollBy(key.upArrow || key.pageUp ? step : -step);
      return;
    }
    if (key.ctrl && inputStr === "g") {
      scrollBy(Number.NEGATIVE_INFINITY);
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
    frozen.current = null;
    setScrollOffset(0);
    scrollOffsetRef.current = 0;
    queuedItemsRef.current = [];
    queuedFlushRef.current = "";
    setItems(historyItems(entries));
  };

  const clearView = () => {
    frozen.current = null;
    setScrollOffset(0);
    scrollOffsetRef.current = 0;
    queuedItemsRef.current = [];
    queuedFlushRef.current = "";
    setItems([]);
  };

  async function handleSlash(text: string) {
    setInput("");
    setSlashIndex(0);
    scrollBy(Number.NEGATIVE_INFINITY);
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
    scrollBy(Number.NEGATIVE_INFINITY);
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
      <Box flexDirection="column" marginTop={1}>
        {visible.length > 0 && (
          <Text wrap="truncate-end">{visible.join("\n")}</Text>
        )}
        {busy && !streamingId && !scrollOffset ? (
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
          <Text color={input ? "white" : "gray"} wrap="truncate-start">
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
      <Text color={scrollOffset ? "yellow" : "gray"} wrap="truncate-end">
        {scrollOffset
          ? `▲ History · Ctrl+G latest · rows ${start + 1}–${start + visible.length}/${rows.length}`
          : "↑↓ / wheel / PgUp/PgDn scroll • /settings • /model • Ctrl+C exit"}
        {pendingPerm ? " • y/n/a permission" : ""}
        {sessionId ? ` • resume ${sessionId.slice(0, 8)}` : ""}
      </Text>
    </Box>
  );
}
