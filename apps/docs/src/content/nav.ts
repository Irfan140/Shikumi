export type NavItem = { title: string; path: string; file: string };
export type NavSection = { title: string; items: NavItem[] };

export const nav: NavSection[] = [
  { title: "Introduction", items: [
    { title: "What is Shikumi?", path: "what-is-shikumi", file: "introduction/what-is-shikumi.md" },
    { title: "Why Shikumi?", path: "why-shikumi", file: "introduction/why-shikumi.md" },
  ]},
  { title: "Getting started", items: [
    { title: "Installation", path: "installation", file: "getting-started/installation.md" },
    { title: "Quick start", path: "quick-start", file: "getting-started/quick-start.md" },
    { title: "Connect a model", path: "configuration", file: "getting-started/configuration.md" },
  ]},
  { title: "Concepts", items: [
    { title: "Architecture", path: "architecture", file: "concepts/architecture.md" },
    { title: "Agent runtime", path: "agent-runtime", file: "concepts/agent-runtime.md" },
    { title: "Built-in tools", path: "tools", file: "concepts/tools.md" },
    { title: "Model context", path: "context", file: "concepts/context.md" },
    { title: "MCP integration", path: "mcp", file: "concepts/mcp.md" },
    { title: "Sessions", path: "sessions", file: "concepts/sessions.md" },
  ]},
  { title: "Guides", items: [
    { title: "Create a tool", path: "creating-tools", file: "guides/creating-tools.md" },
    { title: "Connect an MCP server", path: "using-mcp", file: "guides/using-mcp.md" },
  ]},
  { title: "Reference", items: [
    { title: "CLI reference", path: "cli", file: "reference/cli.md" },
    { title: "Configuration", path: "config-reference", file: "reference/configuration.md" },
    { title: "Roadmap", path: "roadmap", file: "reference/roadmap.md" },
  ]},
];

export function prevNext(path: string) {
  const flat = nav.flatMap(s => s.items);
  const idx = flat.findIndex(i => i.path === path);
  if (idx === -1) return { prev: null, next: null };
  return { prev: flat[idx-1] ?? null, next: flat[idx+1] ?? null };
}
