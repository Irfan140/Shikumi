import { House, BookOpen, Lightbulb, Download, Rocket, Cpu, Workflow, Bot, Wrench,
  Layers, Cable, MessagesSquare, Hammer, Plug, Terminal, SlidersHorizontal, Map } from "lucide-react";
import { nav } from "../content/nav";

const icons = {
  "what-is-shikumi": BookOpen, "why-shikumi": Lightbulb,
  installation: Download, "quick-start": Rocket, configuration: Cpu,
  architecture: Workflow, "agent-runtime": Bot, tools: Wrench, context: Layers,
  mcp: Cable, sessions: MessagesSquare, "creating-tools": Hammer, "using-mcp": Plug,
  cli: Terminal, "config-reference": SlidersHorizontal, roadmap: Map,
};

export default function Sidebar({ path }: { path?: string }) {
  return <nav aria-label="Documentation">
    <a href="#/" aria-current={!path ? "page" : undefined}><House /> Overview</a>
    {nav.map(group => <div key={group.title}>
      <h3>{group.title}</h3>
      {group.items.map(item => {
        const Icon = icons[item.path as keyof typeof icons] ?? BookOpen;
        return <a key={item.path} href={"#/docs/" + item.path}
          aria-current={path === item.path ? "page" : undefined}><Icon />{item.title}</a>;
      })}
    </div>)}
  </nav>;
}
