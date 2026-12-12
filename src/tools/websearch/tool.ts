import { lookup } from "node:dns/promises";
import type { IncomingMessage } from "node:http";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { z } from "zod";
import { createTool } from "../../agent/tools/tool.ts";

const REQUEST_TIMEOUT_MS = 8000;
const MAX_RESPONSE_BYTES = 1_000_000;
const MAX_REDIRECTS = 4;
const MAX_ADDRESS_ATTEMPTS = 4;
const BLOCKED_IPV4_RANGES: readonly [number, number][] = [
  [0x00000000, 8], // Current network
  [0x0a000000, 8], // Private
  [0x64400000, 10], // Shared address space
  [0x7f000000, 8], // Loopback
  [0xa9fe0000, 16], // Link-local
  [0xac100000, 12], // Private
  [0xc0000000, 24], // IETF protocol assignments
  [0xc0000200, 24], // Documentation
  [0xc0586300, 24], // 6to4 relay anycast
  [0xc0a80000, 16], // Private
  [0xc6120000, 15], // Benchmarking
  [0xc6336400, 24], // Documentation
  [0xcb007100, 24], // Documentation
  [0xe0000000, 4], // Multicast
  [0xf0000000, 4], // Reserved and broadcast
];

type ResolvedAddress = { address: string; family: number };
type SafeResponse = {
  statusCode: number;
  location?: string;
  contentEncoding?: string;
  body: string;
  url: URL;
};

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 8000);
}

function detectStack(html: string): string[] {
  const h = html.toLowerCase();
  const hits: string[] = [];
  if (h.includes("next")) hits.push("Next.js");
  if (h.includes("react")) hits.push("React");
  if (h.includes("tailwind")) hits.push("Tailwind CSS");
  if (h.includes("vercel")) hits.push("Vercel");
  if (h.includes("astro")) hits.push("Astro");
  if (h.includes("framer")) hits.push("Framer Motion");
  if (h.includes("vite")) hits.push("Vite");
  return [...new Set(hits)];
}

function inIpv4Range(address: number, network: number, prefix: number) {
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  return (address & mask) >>> 0 === (network & mask) >>> 0;
}

function ipv4Number(address: string): number | null {
  const parts = address.split(".").map(Number);
  if (
    parts.length !== 4 ||
    parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)
  )
    return null;
  return parts.reduce((value, part) => value * 256 + part, 0);
}

function ipv6Number(address: string): bigint | null {
  if (address.includes("%")) return null;
  let value = address.toLowerCase();
  if (value.includes(".")) {
    const lastColon = value.lastIndexOf(":");
    const ipv4 = ipv4Number(value.slice(lastColon + 1));
    if (lastColon < 0 || ipv4 === null) return null;
    value = `${value.slice(0, lastColon + 1)}${(ipv4 >>> 16).toString(16)}:${(ipv4 & 0xffff).toString(16)}`;
  }

  const halves = value.split("::");
  if (halves.length > 2) return null;
  const parseHalf = (half: string) =>
    half
      ? half
          .split(":")
          .map((part) =>
            /^[0-9a-f]{1,4}$/.test(part)
              ? Number.parseInt(part, 16)
              : Number.NaN,
          )
      : [];
  const left = parseHalf(halves[0]);
  const right = parseHalf(halves[1] ?? "");
  if ([...left, ...right].some(Number.isNaN)) return null;
  const zeroCount = halves.length === 2 ? 8 - left.length - right.length : 0;
  if (
    (halves.length === 1 && left.length !== 8) ||
    (halves.length === 2 && zeroCount < 1)
  )
    return null;

  return [...left, ...Array<number>(zeroCount).fill(0), ...right].reduce(
    (result, group) => (result << 16n) | BigInt(group),
    0n,
  );
}

function inIpv6Range(address: bigint, network: bigint, prefix: number) {
  const shift = BigInt(128 - prefix);
  return address >> shift === network >> shift;
}

function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) {
    const number = ipv4Number(address);
    return (
      number !== null &&
      !BLOCKED_IPV4_RANGES.some(([network, prefix]) =>
        inIpv4Range(number, network, prefix),
      )
    );
  }
  if (family !== 6) return false;

  const number = ipv6Number(address);
  if (number === null) return false;
  const globalUnicast = inIpv6Range(number, 0x2000n << 112n, 3);
  const specialPurpose =
    inIpv6Range(number, 0x20010db8n << 96n, 32) ||
    inIpv6Range(number, 0x20010000n << 96n, 23) ||
    inIpv6Range(number, 0x2002n << 112n, 16) ||
    inIpv6Range(number, 0x3fffn << 112n, 20);
  return globalUnicast && !specialPurpose;
}

async function resolvePublicAddresses(url: URL): Promise<ResolvedAddress[]> {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only HTTP and HTTPS URLs are allowed");
  }
  if (url.username || url.password) {
    throw new Error("URLs containing credentials are not allowed");
  }
  const expectedPort = url.protocol === "https:" ? "443" : "80";
  if (url.port && url.port !== expectedPort) {
    throw new Error("Only standard HTTP and HTTPS ports are allowed");
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    isIP(hostname) === 0 &&
    (!hostname.includes(".") ||
      [
        ".localhost",
        ".local",
        ".internal",
        ".test",
        ".invalid",
        ".example",
      ].some((suffix) => hostname.endsWith(suffix)))
  ) {
    throw new Error("Local hostnames are not allowed");
  }

  const addresses = isIP(hostname)
    ? [{ address: hostname, family: isIP(hostname) }]
    : await lookup(hostname, { all: true, verbatim: true });
  if (
    !addresses.length ||
    addresses.some(({ address }) => !isPublicAddress(address))
  ) {
    throw new Error("URL resolves to a non-public network address");
  }
  return addresses;
}

async function readResponse(response: IncomingMessage): Promise<{
  statusCode: number;
  location?: string;
  contentEncoding?: string;
  body: string;
}> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_RESPONSE_BYTES) {
      response.destroy();
      throw new Error(`Response exceeds ${MAX_RESPONSE_BYTES} bytes`);
    }
    chunks.push(buffer);
  }
  const encoding = response.headers["content-encoding"];
  return {
    statusCode: response.statusCode ?? 0,
    location:
      typeof response.headers.location === "string"
        ? response.headers.location
        : undefined,
    contentEncoding: Array.isArray(encoding) ? encoding.join(",") : encoding,
    body: Buffer.concat(chunks).toString("utf-8"),
  };
}

async function requestPinned(
  url: URL,
  address: ResolvedAddress,
  signal: AbortSignal,
): Promise<Omit<SafeResponse, "url">> {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: address.address,
      family: address.family,
      port: Number(url.port) || (url.protocol === "https:" ? 443 : 80),
      path: `${url.pathname}${url.search}`,
      method: "GET",
      headers: {
        host: url.host,
        "user-agent": "Shikumi/0.1 (compatible; fetch)",
        "accept-encoding": "identity",
      },
      agent: false,
      signal,
    };
    const onResponse = (response: IncomingMessage) => {
      void readResponse(response).then(resolve, reject);
    };
    const request =
      url.protocol === "https:"
        ? httpsRequest(
            {
              ...options,
              ...(isIP(url.hostname.replace(/^\[|\]$/g, "")) === 0
                ? { servername: url.hostname }
                : {}),
            },
            onResponse,
          )
        : httpRequest(options, onResponse);
    request.on("error", reject);
    request.end();
  });
}

async function requestWithPublicAddresses(
  url: URL,
  addresses: ResolvedAddress[],
  signal: AbortSignal,
): Promise<Omit<SafeResponse, "url">> {
  let lastError: unknown;
  const candidates = [...addresses]
    .sort((a, b) => a.family - b.family)
    .slice(0, MAX_ADDRESS_ATTEMPTS);
  for (const address of candidates) {
    try {
      return await requestPinned(url, address, signal);
    } catch (error) {
      lastError = error;
      if (signal.aborted) throw error;
    }
  }
  throw lastError ?? new Error("No public addresses available for URL");
}

async function requestPublicUrl(
  input: URL,
  signal?: AbortSignal,
): Promise<SafeResponse> {
  let url = new URL(input);
  const deadline = Date.now() + REQUEST_TIMEOUT_MS;
  for (let redirects = 0; ; redirects++) {
    signal?.throwIfAborted();
    const addresses = await resolvePublicAddresses(url);
    signal?.throwIfAborted();
    const remainingTime = deadline - Date.now();
    if (remainingTime <= 0) throw new Error("Request timed out");
    const response = await requestWithPublicAddresses(
      url,
      addresses,
      signal
        ? AbortSignal.any([signal, AbortSignal.timeout(remainingTime)])
        : AbortSignal.timeout(remainingTime),
    );
    if (
      [301, 302, 303, 307, 308].includes(response.statusCode) &&
      response.location
    ) {
      if (redirects >= MAX_REDIRECTS) {
        throw new Error("Too many redirects");
      }
      url = new URL(response.location, url);
      continue;
    }
    return { ...response, url };
  }
}

async function fetchUrl(input: string, signal?: AbortSignal): Promise<string> {
  const res = await requestPublicUrl(new URL(input), signal);
  if (res.statusCode < 200 || res.statusCode >= 300) {
    throw new Error(`HTTP ${res.statusCode}`);
  }
  if (res.contentEncoding && res.contentEncoding !== "identity") {
    throw new Error("Compressed responses are not supported");
  }
  const html = res.body;
  const text = stripHtml(html);
  const stack = detectStack(html);
  const stackLine = stack.length
    ? `\nDetected tech hints: ${stack.join(", ")}`
    : "";
  const title = (html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ?? "").trim();
  return `URL: ${res.url.href}\nTitle: ${title}\n${text}${stackLine}`;
}

async function searchDuckDuckGo(
  query: string,
  count: number,
  signal?: AbortSignal,
): Promise<string | null> {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`;
  const res = await requestPublicUrl(new URL(url), signal);
  if (res.statusCode < 200 || res.statusCode >= 300) return null;
  if (res.contentEncoding && res.contentEncoding !== "identity") return null;
  const data = JSON.parse(res.body) as {
    AbstractText?: string;
    AbstractURL?: string;
    RelatedTopics?: { Text?: string; FirstURL?: string }[];
  };
  const lines: string[] = [];
  if (data.AbstractText) {
    lines.push(
      `Summary: ${data.AbstractText}${data.AbstractURL ? ` (${data.AbstractURL})` : ""}`,
    );
  }
  for (const t of (data.RelatedTopics ?? []).slice(0, count)) {
    if (t?.Text)
      lines.push(`- ${t.Text}${t.FirstURL ? ` (${t.FirstURL})` : ""}`);
  }
  if (!lines.length) return null;
  return `DuckDuckGo results for "${query}":\n${lines.join("\n").slice(0, 8000)}`;
}

export function webSearchTool() {
  return createTool({
    name: "web_search",
    description:
      "Search public web content or fetch a public HTTP(S) URL on standard ports. Local and private network destinations are blocked. If the query contains an HTTP(S) URL, fetches and extracts page text + tech hints. If it mentions a bare domain, tries fetching that site. Otherwise falls back to DuckDuckGo instant answers.",
    inputSchema: z.object({
      query: z
        .string()
        .min(1)
        .describe(
          "URL or search query, e.g. 'https://example.com' or 'latest bun release notes'",
        ),
      count: z.number().int().min(1).max(10).default(5),
    }),
    execute: async ({ query, count }, ctx) => {
      const trimmed = query.trim();
      const urlMatch = trimmed.match(/https?:\/\/[^\s"']+/);
      if (urlMatch) {
        try {
          const content = await fetchUrl(urlMatch[0], ctx.signal);
          return { success: true, content };
        } catch (e) {
          return {
            success: false,
            content: `Failed to fetch the requested URL: ${(e as Error).message}`,
            isError: true,
          };
        }
      }
      const domainMatch = trimmed.match(
        /([a-z0-9-]+\.[a-z]{2,})(?:\/[^\s]*)?/i,
      );
      if (domainMatch) {
        const candidate = `https://${domainMatch[0].replace(/^https?:\/\//, "")}`;
        try {
          const content = await fetchUrl(candidate, ctx.signal);
          return {
            success: true,
            content: `Query: "${trimmed}"\nFetched ${candidate}:\n${content}`,
          };
        } catch {}
      }
      try {
        const answer = await searchDuckDuckGo(trimmed, count, ctx.signal);
        if (answer) return { success: true, content: answer };
      } catch {}
      return {
        success: true,
        content: `Web search for "${trimmed}" returned no instant answer. Tip: provide a full https:// URL to fetch page content directly.`,
      };
    },
  });
}
