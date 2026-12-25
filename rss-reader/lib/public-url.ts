import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

// Fetching an address someone else chose (a picture in a feed): only ever a public web
// server, never this machine or the network behind it.

const PRIVATE = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
] as const)
  PRIVATE.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [
  ["::", 128],
  ["::1", 128],
  ["64:ff9b::", 96],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const)
  PRIVATE.addSubnet(net, bits, "ipv6");

export function isPrivateAddress(address: string) {
  // BlockList reads ::ffff:10.0.0.1 as the IPv4 address it wraps.
  const family = isIP(address);
  return family === 0 || PRIVATE.check(address, family === 6 ? "ipv6" : "ipv4");
}

export class NotPublic extends Error {}

async function assertPublic(url: URL) {
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new NotPublic("scheme");
  // The end-to-end tests serve their pictures from this machine.
  if (process.env.ALLOW_PRIVATE_FETCH === "1") return;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (addresses.length === 0 || addresses.some((a) => isPrivateAddress(a.address))) {
    throw new NotPublic(host);
  }
}

/** fetch() for a public address, checking every redirect on the way too. */
export async function fetchPublic(input: string, init: RequestInit = {}, hops = 4) {
  let url = new URL(input);
  for (let i = 0; i <= hops; i++) {
    await assertPublic(url);
    const res = await fetch(url, { ...init, redirect: "manual" });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get("location") : null;
    if (!next) return res;
    await res.body?.cancel().catch(() => undefined);
    url = new URL(next, url);
  }
  throw new Error("Too many redirects");
}
