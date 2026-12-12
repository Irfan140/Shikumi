# Create a tool

This example adds a read-only tool that counts characters in a string. Work from a [source checkout](#/docs/installation#run-from-source).

## Define the input

Create `src/tools/count/tool.ts`. The tool executor validates arguments before it calls `execute`.

```ts
import { z } from "zod";
import { createTool } from "../../agent/tools/tool.ts";

export function countCharacters() {
  return createTool({
    name: "count_characters",
    description: "Count Unicode code points in a string.",
    inputSchema: z.object({ text: z.string() }),
    execute: async ({ text }) => ({
      success: true,
      content: String(Array.from(text).length),
    }),
  });
}
```

## Register the tool

In `src/tools/index.ts`, add this import alongside the other tool imports.

```ts
import { countCharacters } from "./count/tool.ts";
```

Add `countCharacters(),` to the existing array inside `registerBuiltInTools`. Register each name only once.

## Choose permissions

Add `"count_characters"` to `PLAN_ALLOWED` in `src/agent/permissions/permissions.ts`. That set also contributes to `BUILT_IN_TOOLS`. A tool that changes files or executes commands belongs in `CRITICAL_TOOLS` instead.

For tools that access files, call `resolveSafePath(ctx.workspaceRoot, path)`. Pass `ctx.signal` to long-running operations. Return `{ success: false, content, isError: true }` for errors the model should see.

## Verify the result

```bash
bun run typecheck
bun run lint
bun run build
bun run dev
```

Run `/tools` and look for `count_characters`. With a connected model, ask it to call the tool on the string `Shikumi`. Press **Ctrl+T** to inspect the result. It should return `7`.
