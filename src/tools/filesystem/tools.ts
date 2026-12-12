import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { z } from "zod";
import { createTool } from "../../agent/tools/tool.ts";
import { FilesystemError } from "../../errors/errors.ts";
import { resolveSafePath } from "../../infrastructure/filesystem/safe-path.ts";

export function filesystemTools() {
  return [
    readFileTool(),
    writeFileTool(),
    listDirectoryTool(),
    searchFilesTool(),
  ];
}

function readFileTool() {
  return createTool({
    name: "read_file",
    description:
      "Read a file from the workspace. Path is relative to workspace root.",
    inputSchema: z.object({ path: z.string().min(1) }),
    execute: async ({ path }, ctx) => {
      const abs = resolveSafePath(ctx.workspaceRoot, path);
      if (!existsSync(abs))
        return {
          success: false,
          content: `File not found: ${path}`,
          isError: true,
        };
      try {
        const data = readFileSync(abs, "utf-8");
        return { success: true, content: data.slice(0, 50000) };
      } catch (e) {
        throw new FilesystemError((e as Error).message, e);
      }
    },
  });
}

function writeFileTool() {
  return createTool({
    name: "write_file",
    description:
      "Write content to a file. Creates parent directories if needed.",
    inputSchema: z.object({ path: z.string().min(1), content: z.string() }),
    execute: async ({ path, content }, ctx) => {
      const abs = resolveSafePath(ctx.workspaceRoot, path);
      try {
        mkdirSync(dirname(abs), { recursive: true });
        const safeAbs = resolveSafePath(ctx.workspaceRoot, path);
        writeFileSync(safeAbs, content, "utf-8");
        return {
          success: true,
          content: `Wrote ${Buffer.byteLength(content)} bytes to ${path}`,
        };
      } catch (e) {
        throw new FilesystemError((e as Error).message, e);
      }
    },
  });
}

function listDirectoryTool() {
  return createTool({
    name: "list_directory",
    description: "List files and directories at a path.",
    inputSchema: z.object({ path: z.string().default(".") }),
    execute: async ({ path }, ctx) => {
      const abs = resolveSafePath(ctx.workspaceRoot, path);
      if (!existsSync(abs))
        return { success: false, content: `Not found: ${path}`, isError: true };
      try {
        const entries = readdirSync(abs, {
          withFileTypes: true,
        }) as unknown as { isDirectory(): boolean; name: string }[];
        const lines = [...entries]
          .sort((a, b) => {
            const dirOrder = Number(b.isDirectory()) - Number(a.isDirectory());
            if (dirOrder !== 0) return dirOrder;
            return String(a.name).localeCompare(String(b.name));
          })
          .map((e) => `${e.isDirectory() ? "dir " : "file"} ${String(e.name)}`);
        return { success: true, content: lines.join("\n") || "(empty)" };
      } catch (e) {
        throw new FilesystemError((e as Error).message, e);
      }
    },
  });
}

function searchFilesTool() {
  return createTool({
    name: "search_files",
    description: "Search for a pattern in files under workspace.",
    inputSchema: z.object({
      pattern: z.string().min(1),
      path: z.string().default("."),
    }),
    execute: async ({ pattern, path }, ctx) => {
      const workspaceRoot = resolveSafePath(ctx.workspaceRoot, ".");
      const abs = resolveSafePath(ctx.workspaceRoot, path);
      if (!existsSync(abs) || !statSync(abs).isDirectory())
        return {
          success: false,
          content: `Directory not found: ${path}`,
          isError: true,
        };
      const results: string[] = [];
      const walk = (dir: string, depth = 0) => {
        if (depth > 6 || results.length >= 50) return;
        let safeDir: string;
        try {
          safeDir = resolveSafePath(
            workspaceRoot,
            relative(workspaceRoot, dir),
          );
        } catch {
          return;
        }
        let entries: ReturnType<typeof readdirSync>;
        try {
          entries = readdirSync(safeDir, {
            withFileTypes: true,
          }) as unknown as ReturnType<typeof readdirSync>;
        } catch {
          return;
        }
        for (const e of entries) {
          const name = String(e.name);
          if (
            name.startsWith(".") ||
            name === "node_modules" ||
            e.isSymbolicLink()
          )
            continue;
          const full = join(safeDir, name);
          const display = relative(workspaceRoot, full) || ".";
          let safeFull: string;
          try {
            safeFull = resolveSafePath(workspaceRoot, display);
          } catch {
            continue;
          }
          if (e.isDirectory()) walk(safeFull, depth + 1);
          else if (name.includes(pattern)) results.push(display);
          else {
            try {
              const stat = statSync(safeFull);
              if (stat.size > 200000) continue;
              const c = readFileSync(safeFull, "utf-8");
              if (c.includes(pattern)) results.push(display);
            } catch {}
          }
          if (results.length >= 50) break;
        }
      };
      walk(abs);
      return { success: true, content: results.join("\n") || "No matches" };
    },
  });
}
