import { test } from "node:test";
import assert from "node:assert/strict";
import { picture } from "@/lib/picture";
import { fetchPublic, isPrivateAddress, NotPublic } from "@/lib/public-url";

test("pictures are asked for at the size they're shown, when that helps", () => {
  assert.equal(
    picture("https://x.org/a.jpg?v=1", 320),
    "/api/image?w=320&url=https%3A%2F%2Fx.org%2Fa.jpg%3Fv%3D1"
  );
  for (const same of [
    "https://i.ytimg.com/vi/x/hq.jpg",
    "/icons/a.png",
    "data:image/png;base64,x",
    "https://x.org/a.gif",
    "https://x.org/a.svg?x",
  ])
    assert.equal(picture(same, 320), same);
  assert.equal(picture(null, 320), undefined);
});

test("private addresses are recognised, however they're written", () => {
  for (const ip of [
    "127.0.0.1",
    "10.1.2.3",
    "172.20.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "::1",
    "fd00::1",
    "fe80::1",
    "::ffff:10.0.0.1",
    "::ffff:169.254.169.254",
    "not-an-ip",
  ])
    assert.equal(isPrivateAddress(ip), true, ip);
  for (const ip of ["8.8.8.8", "151.101.1.69", "172.32.0.1", "2606:4700::1111", "::ffff:8.8.8.8"])
    assert.equal(isPrivateAddress(ip), false, ip);
});

test("a picture address can't reach this machine or its network", async () => {
  for (const url of [
    "http://127.0.0.1:5432/",
    "http://[::1]/a.png",
    "http://169.254.169.254/latest/meta-data",
    "http://2130706433/",
    "http://localhost/a.png",
    "ftp://example.com/a.png",
  ])
    await assert.rejects(fetchPublic(url), NotPublic, url);
});
