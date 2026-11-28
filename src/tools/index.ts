import type { ToolRegistry } from "../agent/tools/tool-registry.ts";
import { filesystemTools } from "./filesystem/tools.ts";
import { gitTools } from "./git/tools.ts";
import { shellTool } from "./shell/tool.ts";
import { timeTool } from "./time/tool.ts";
import { webSearchTool } from "./websearch/tool.ts";

export function registerBuiltInTools(registry: ToolRegistry) {
  for (const t of [
    ...filesystemTools(),
    shellTool(),
    ...gitTools(),
    timeTool(),
    webSearchTool(),
  ])
    registry.register(t);
}
