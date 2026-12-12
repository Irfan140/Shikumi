import { ArrowDown } from "lucide-react";

export default function Architecture() {
  return <figure>
    <figcaption>AgentLoop.run()</figcaption>
    <ArrowDown />
    <div className="calls">
      <div>ContextManager<small>Build context</small></div>
      <div>ModelProvider<small>Stream a response</small></div>
      <div>needsPermission()<small>Check tool access</small></div>
      <div>ToolExecutor<small>Run allowed tools</small></div>
    </div>
  </figure>;
}
