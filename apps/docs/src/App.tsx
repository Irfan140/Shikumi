import { useLayoutEffect, useState } from "react";
import Header from "./components/Header";
import Sidebar from "./components/Sidebar";
import { pages } from "./content/library";
import Docs from "./pages/Docs";
import Landing from "./pages/Landing";

function scrollToSection(section?: string) {
  const target = section && document.getElementById(section);
  if (target) target.scrollIntoView();
  else window.scrollTo(0, 0);
}

export default function App() {
  const [hash, setHash] = useState(location.hash);
  const [route, section] = hash.slice(1).split("#");
  const page = pages.find(item => route === "/docs/" + item.path);
  useLayoutEffect(() => {
    const navigate = () => setHash(location.hash);
    // A second click on the current fragment does not emit hashchange.
    function revisit(event: MouseEvent) {
      const link = event.target instanceof Element && event.target.closest("a");
      if (!link || link.href !== location.href || event.ctrlKey || event.metaKey || event.shiftKey) return;
      scrollToSection(section);
    }
    document.addEventListener("click", revisit);
    window.addEventListener("hashchange", navigate);
    return () => {
      document.removeEventListener("click", revisit);
      window.removeEventListener("hashchange", navigate);
    };
  }, [section]);
  useLayoutEffect(() => {
    document.title = (page?.title ?? "Overview") + " · Shikumi Docs";
    scrollToSection(section);
  }, [page, section]);

  return <>
    <Header path={page?.path} />
    <div className="shell">
      <aside><Sidebar path={page?.path} /></aside>
      <main>{page ? <Docs key={page.path} page={page} /> : <Landing />}</main>
    </div>
  </>;
}
