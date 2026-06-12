import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { findBlockedDomain, domainRegex } from "../shared/domains.js";

const SITES = ["youtube.com", "x.com"];

describe("findBlockedDomain", () => {
  it("exact domain match", () => {
    assert.equal(findBlockedDomain("https://youtube.com/watch", SITES), "youtube.com");
  });

  it("subdomain match (www)", () => {
    assert.equal(findBlockedDomain("https://www.youtube.com/", SITES), "youtube.com");
  });

  it("trailing dot in hostname", () => {
    assert.equal(findBlockedDomain("https://m.youtube.com./", SITES), "youtube.com");
  });

  it("case-insensitive host", () => {
    assert.equal(findBlockedDomain("https://YOUTUBE.com", SITES), "youtube.com");
  });

  it("non-matching domain returns null", () => {
    assert.equal(findBlockedDomain("https://notyoutube.com", SITES), null);
  });

  it("host-suffix attack returns null", () => {
    assert.equal(findBlockedDomain("https://youtube.com.evil.com", SITES), null);
  });

  it("invalid URL returns null", () => {
    assert.equal(findBlockedDomain("no-es-url", SITES), null);
  });
});

describe("domainRegex", () => {
  const re = new RegExp(domainRegex("youtube.com"));

  it("matches bare domain with trailing slash", () => {
    assert.ok(re.test("https://youtube.com/"));
  });

  it("matches subdomain with path, query and fragment", () => {
    assert.ok(re.test("http://sub.youtube.com/a?b#c"));
  });

  it("matches with explicit port", () => {
    assert.ok(re.test("https://youtube.com:443"));
  });

  it("matches query directly after host", () => {
    assert.ok(re.test("https://youtube.com?x"));
  });

  it("matches fragment directly after host", () => {
    assert.ok(re.test("https://youtube.com#y"));
  });

  it("matches bare domain without trailing slash", () => {
    assert.ok(re.test("https://youtube.com"));
  });

  it("does not match host-prefix attack", () => {
    assert.ok(!re.test("https://evilyoutube.com/"));
  });

  it("does not match host-suffix attack", () => {
    assert.ok(!re.test("https://youtube.com.evil.com/"));
  });

  it("does not match non-http scheme", () => {
    assert.ok(!re.test("ftp://youtube.com/"));
  });

  it("match[0] === full URL (\\0 invariant)", () => {
    const url = "https://youtube.com/abc";
    const m = url.match(re);
    assert.ok(m !== null);
    assert.equal(m[0], url);
  });
});
