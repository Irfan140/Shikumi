import { useEffect, useState } from "react";
import { Markdown } from "../components/Markdown";
import { prevNext } from "../content/nav";

const rawModules = import.meta.glob("../content/**/*.md", { query: "?raw", import: "default" }) as Record<string, () => Promise<string>>;

export function DocsPage({ path, onNavigate }: { path: string; onNavigate: (p: string) => void }) {
  const [loaded, setLoaded] = useState<{ path: string; text: string } | null>(null);
  const file = findFile(path);
  const loader = file ? rawModules[`../content/${file}`] : undefined;
  const text = loader
    ? loaded?.path === path
      ? loaded.text
      : "Loading…"
    : notFoundText(path);

  useEffect(() => {
    if (!loader) return;
    let cancelled = false;
    loader()
      .then((text) => {
        if (!cancelled) setLoaded({ path, text });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ path, text: notFoundText(path) });
      });
    return () => { cancelled = true; };
  }, [loader, path]);

  const { prev, next } = prevNext(path);
  return (
    <div className="doc-page">
      <Markdown text={text} />
      <div className="doc-nav">
        {prev ? <a href={`#/docs/${prev.path}`} onClick={e=>{e.preventDefault(); onNavigate(prev.path);}}>← {prev.title}</a> : <span />}
        {next ? <a href={`#/docs/${next.path}`} onClick={e=>{e.preventDefault(); onNavigate(next.path);}}>{next.title} →</a> : <span />}
      </div>
    </div>
  );
}

function findFile(path: string): string | undefined {
  const map: Record<string,string> = {
    "what-is-shikumi": "introduction/what-is-shikumi.md",
    "why-shikumi": "introduction/why-shikumi.md",
    "installation": "getting-started/installation.md",
    "quick-start": "getting-started/quick-start.md",
    "configuration": "getting-started/configuration.md",
    "architecture": "concepts/architecture.md",
    "agent-runtime": "concepts/agent-runtime.md",
    "tools": "concepts/tools.md",
    "context": "concepts/context.md",
    "mcp": "concepts/mcp.md",
    "sessions": "concepts/sessions.md",
    "creating-tools": "guides/creating-tools.md",
    "using-mcp": "guides/using-mcp.md",
    "cli": "reference/cli.md",
    "config-reference": "reference/configuration.md",
    "roadmap": "reference/roadmap.md",
  };
  return map[path];
}

function notFoundText(path: string): string {
  return `# Not found\nNo document for \`${path}\``;
}
