import { useEffect, useState } from "react";
import { Check, Copy, Terminal } from "lucide-react";
import { marked, type Token } from "marked";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import json from "highlight.js/lib/languages/json";
import typescript from "highlight.js/lib/languages/typescript";

hljs.registerLanguage("bash", bash);
hljs.registerLanguage("json", json);
hljs.registerLanguage("typescript", typescript);

export function CopyButton({ text, label = "Copy code" }: { text: string; label?: string }) {
  const [status, setStatus] = useState("");
  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(""), 2000);
    return () => clearTimeout(timer);
  }, [status]);
  return <button aria-label={status || label} title={label} onClick={async () => {
    try { await navigator.clipboard.writeText(text); setStatus("Copied"); }
    catch { setStatus("Copy failed"); }
  }}>{status === "Copied" ? <Check /> : <Copy />}{status || (label !== "Copy code" && label)}</button>;
}

export function Code({ text, lang = "bash" }: { text: string; lang?: string }) {
  return <pre><code>{hljs.getLanguage(lang)
    ? <span dangerouslySetInnerHTML={{ __html: hljs.highlight(text, { language: lang }).value }} />
    : text}</code></pre>;
}

export default function Markdown({ tokens }: { tokens: Token[] }) {
  return tokens.map((token, i) => token.type === "code"
    ? <div className="snippet" key={i}>
        <div className="bar"><Terminal />{token.lang || "text"}<CopyButton text={token.text} /></div>
        <Code text={token.text} lang={token.lang || "text"} />
      </div>
    : token.type !== "space" && <div key={i} dangerouslySetInnerHTML={{ __html: marked.parser([token]) }} />);
}
