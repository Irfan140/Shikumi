import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, ChevronRight, List } from "lucide-react";
import { type Page, repo } from "../content/library";
import { prevNext } from "../content/nav";
import Markdown, { CopyButton } from "../components/Markdown";
import Architecture from "../components/Architecture";

function Contents({ page }: { page: Page }) {
  const [active, setActive] = useState("");
  useEffect(() => {
    const headings = Array.from(document.querySelectorAll("article h2"));
    function update() {
      const bottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      const current = headings.filter(h => bottom || h.getBoundingClientRect().top <= 125).pop();
      setActive(current?.id ?? "");
    }
    update();
    window.addEventListener("scroll", update);
    return () => window.removeEventListener("scroll", update);
  }, [page]);
  return <div className="contents">
    <strong><List /> On this page</strong>
    {page.sections.slice(1).map(s => <a key={s.id} href={s.href}
      aria-current={active === s.id ? "location" : undefined}>{s.title}</a>)}
    <a className="source" href={repo + "/blob/main/apps/docs/src/content/" + page.file}>View source <ArrowUpRight /></a>
  </div>;
}

export default function Docs({ page }: { page: Page }) {
  const { prev, next } = prevNext(page.path);
  return <div className="reader">
    <article>
      <div className="crumb"><a href="#/">Docs</a><ChevronRight />{page.group}
        <CopyButton text={page.source} label="Copy page" /></div>
      {page.sections.map(s => <section key={s.id}>
        {s.id && <h2 id={s.id}><a href={s.href}>{s.title}</a></h2>}
        <Markdown tokens={s.tokens} />
        {!s.id && page.path === "architecture" && <Architecture />}
      </section>)}
      <div className="pager">
        {prev && <a href={"#/docs/" + prev.path}><small><ArrowLeft /> Previous</small>{prev.title}</a>}
        {next && <a className="next" href={"#/docs/" + next.path}><small>Next <ArrowRight /></small>{next.title}</a>}
      </div>
    </article>
    <Contents page={page} />
  </div>;
}
