import { useState } from "react";
import { ArrowRight, ArrowUpRight, Cable, Cpu, MessagesSquare, Terminal, Workflow, Wrench } from "lucide-react";
import { Code, CopyButton } from "../components/Markdown";
import { repo } from "../content/library";

const cards = [
  { icon: Cpu, title: "Connect a model", path: "configuration", text: "Set up OpenAI or Groq and switch models mid-session." },
  { icon: Terminal, title: "CLI reference", path: "cli", text: "Find shell commands, shortcuts and slash commands." },
  { icon: Wrench, title: "Tools and permissions", path: "tools", text: "See what the agent can read, change and run." },
  { icon: MessagesSquare, title: "Sessions", path: "sessions", text: "Name conversations and pick up where you left off." },
  { icon: Cable, title: "Connect an MCP server", path: "using-mcp", text: "Add external tools through a local stdio server." },
  { icon: Workflow, title: "Architecture", path: "architecture", text: "Follow a prompt through the agent loop and into storage." },
];

function Stack() {
  return <svg className="stack" viewBox="0 0 390 284" fill="none" aria-hidden="true">
    <defs>
      <pattern id="dots" width="14" height="14" patternUnits="userSpaceOnUse">
        <circle cx="7" cy="7" r="1" fill="currentColor" opacity=".18"/>
      </pattern>
      <path id="plane" d="m195 18 116 57-116 57L79 75Z"/>
      <path id="edge" d="m79 75 116 57 116-57v12l-116 57L79 87Z"/>
    </defs>
    <rect width="390" height="284" fill="url(#dots)"/>
    <g stroke="currentColor" opacity=".35">
      <path d="M14 43l362 178M14 221 376 43M195 0v279M79 16v217M311 16v217" strokeDasharray="3 5"/>
      <path d="M30 74h10m-5-5v10m315 120h10m-5-5v10M30 213h10m-5-5v10m315-176h10m-5-5v10"/>
    </g>
    {[112,56,0].map(y => <g key={y} transform={"translate(0 " + y + ")"} strokeLinejoin="round"
      stroke={y ? "var(--muted)" : "#ffc369"}>
      <use href="#edge" fill={y ? "var(--panel)" : "#b7701c"}/>
      <use href="#plane" fill={y ? "var(--raised)" : "#f6b854"}/>
      <path d="M195 132v12M94 88l12 6m5 2 5 3"/>
      {!!y && <path d="m98 75 97 48 97-48" strokeDasharray="3 4" opacity=".6"/>}
    </g>)}
    <path d="m151 68 39 1-1 19m12 6 28-14" stroke="#25180a" strokeWidth="8"/>
  </svg>;
}

function Install() {
  const [source, setSource] = useState(false);
  const command = source ? "git clone " + repo + ".git\ncd Shikumi\nbun install\nbun run dev" : "bun add -g @irfan140/shikumi";
  return <section>
    <div className="section-title"><h2>Installation</h2><a href="#/docs/installation">Full guide <ArrowRight /></a></div>
    <div className="snippet">
      <div className="bar">
        <button aria-pressed={!source} onClick={() => setSource(false)}>Bun</button>
        <button aria-pressed={source} onClick={() => setSource(true)}>From source</button>
        <CopyButton key={command} text={command} />
      </div>
      <Code text={command} />
    </div>
    <p className="hint">Requires <a href="https://bun.sh/">Bun 1.0+</a>. {source ? "The dev command opens the terminal UI." : <>Run <code>shikumi</code> in your project to start a session.</>}</p>
  </section>;
}

export default function Landing() {
  return <div className="home">
    <div className="hero">
      <div>
        <div className="eyebrow">Terminal AI agent</div>
        <h1>Shikumi <span lang="ja">仕組み</span></h1>
        <p>Explore code, review changes and run tools from your terminal. Bring your own model and decide which actions to approve.</p>
        <div className="actions">
          <a href="#/docs/quick-start">Quick start <ArrowRight /></a>
          <a href="#/docs/what-is-shikumi">What is Shikumi?</a>
        </div>
      </div>
      <Stack />
    </div>
    <Install />
    <section><h2>Explore the docs</h2>
      <div className="cards">
        {cards.map(({icon: Icon, title, path, text}) => <a key={path} href={"#/docs/" + path}>
          <Icon /><ArrowUpRight /><h3>{title}</h3><p>{text}</p>
        </a>)}
      </div>
    </section>
    <footer>Shikumi Docs <a href={repo}>GitHub <ArrowUpRight /></a></footer>
  </div>;
}
