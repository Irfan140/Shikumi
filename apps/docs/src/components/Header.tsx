import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Menu, Moon, Search, Sun, X } from "lucide-react";
import { pages, repo } from "../content/library";
import Sidebar from "./Sidebar";

const entries = pages.flatMap(page => page.sections.map(section => ({
  ...section,
  label: section.id ? page.title : page.group,
  text: (page.title + " " + section.title + " " + section.body).toLowerCase(),
})));

function SearchBox({ close }: { close: () => void }) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const term = query.trim().toLowerCase();
  const hits = term ? entries.filter(item => term.split(/\s+/).every(word => item.text.includes(word)))
    .sort((a,b) => Number(b.title.toLowerCase().includes(term)) - Number(a.title.toLowerCase().includes(term)))
    : entries.filter(item => !item.id);

  useEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block: "nearest" });
  }, [index, query]);

  return <>
    <div className="searchbar"><Search />
      <input autoFocus aria-label="Search documentation" placeholder="Search documentation…"
        value={query} onChange={e => { setQuery(e.target.value); setIndex(0); }}
        onKeyDown={e => {
          if (e.key === "Enter" && hits[index]) {
            list.current?.querySelectorAll("a")[index]?.click();
          }
          if (hits.length && ["ArrowUp", "ArrowDown"].includes(e.key)) {
            e.preventDefault();
            setIndex((index + (e.key === "ArrowUp" ? -1 : 1) + hits.length) % hits.length);
          }
        }} />
      <button onClick={close}>Esc</button>
    </div>
    <div ref={list} className="results">
      {hits.map((hit, i) => <a key={hit.href} href={hit.href} onClick={close}
        className={index === i ? "selected" : ""}><small>{hit.label}</small>{hit.title}</a>)}
      {!hits.length && <p>No results. Try “model”, “MCP” or “session”.</p>}
    </div>
  </>;
}

export default function Header({ path }: { path?: string }) {
  const modal = useRef<HTMLDialogElement>(null);
  const [panel, setPanel] = useState<"search" | "menu" | null>(null);
  const [light, setLight] = useState(() => localStorage.getItem("theme") === "light");
  useEffect(() => {
    const theme = light ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("theme", theme);
  }, [light]);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (!modal.current?.open && ((e.key.toLowerCase() === "k" && (e.ctrlKey || e.metaKey)) || e.key === "/")) {
        e.preventDefault();
        setPanel("search");
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    if (panel) modal.current?.showModal();
  }, [panel]);
  const close = () => modal.current?.close();
  return <header><div className="top">
    <button className="menu" aria-label="Open navigation" onClick={() => setPanel("menu")}><Menu /></button>
    <a href="#/" className="brand"><img src="/favicon.svg" width="28" alt=""/>Shikumi <span>/</span><small>Docs</small></a>
    <button className="search" aria-label="Search documentation" onClick={() => setPanel("search")}>
      <Search /><span>Search documentation…</span><kbd>Ctrl K</kbd>
    </button>
    <a className="external" href="https://www.npmjs.com/package/@irfan140/shikumi">npm <ArrowUpRight /></a>
    <a className="external" href={repo}>GitHub <ArrowUpRight /></a>
    <button aria-label={light ? "Use dark theme" : "Use light theme"} onClick={() => setLight(!light)}>
      {light ? <Moon /> : <Sun />}
    </button>
    <dialog ref={modal} aria-label={panel === "menu" ? "Navigation" : "Search documentation"}
      onClose={() => setPanel(null)} onClick={e => { if (e.target === modal.current) close(); }}>
      {panel === "search" && <SearchBox close={close} />}
      {panel === "menu" && <div className="drawer" onClick={e => { if ((e.target as Element).closest("a")) close(); }}>
        <button aria-label="Close navigation" onClick={close}><X /></button><Sidebar path={path} />
      </div>}
    </dialog>
  </div></header>;
}
