import assert from "node:assert/strict";
import { SEARCH_ENGINES, parseKovaSearchQuery, resolveInputToUrl } from "./searchUrl.ts";

// Only genuine web search engines (no YouTube or GitHub)
const engineKeys = Object.keys(SEARCH_ENGINES).sort();
assert.deepEqual(engineKeys, ["bing", "brave", "duckduckgo", "google"]);
assert.equal("youtube" in SEARCH_ENGINES, false);
assert.equal("github" in SEARCH_ENGINES, false);

// Empty/whitespace -> null
assert.equal(resolveInputToUrl("", "google"), null);
assert.equal(resolveInputToUrl("   ", "google"), null);

// Direct URLs, localhost, IPv4, domains
assert.equal(
  resolveInputToUrl("https://github.com/rust-lang", "google"),
  "https://github.com/rust-lang"
);
assert.equal(
  resolveInputToUrl("http://127.0.0.1:3000/test", "google"),
  "http://127.0.0.1:3000/test"
);
assert.equal(resolveInputToUrl("localhost:5173", "google"), "http://localhost:5173");
assert.equal(resolveInputToUrl("192.168.1.1", "google"), "http://192.168.1.1");
assert.equal(resolveInputToUrl("github.com", "google"), "https://github.com");
assert.equal(resolveInputToUrl("akirabox.to/abc", "google"), "https://akirabox.to/abc");

// Queries (single word, multi-word, Arabic, mixed, dotted phrase with space)
assert.equal(
  resolveInputToUrl("youtube", "google"),
  "https://www.google.com/search?q=youtube"
);
assert.equal(
  resolveInputToUrl("speed test", "google"),
  "https://www.google.com/search?q=speed%20test"
);
assert.equal(
  resolveInputToUrl("يوتيوب", "google"),
  "https://www.google.com/search?q=%D9%8A%D9%88%D8%AA%D9%8A%D9%88%D8%A8"
);
assert.equal(
  resolveInputToUrl("مواصفات كرت شاشة rtx", "google"),
  `https://www.google.com/search?q=${encodeURIComponent("مواصفات كرت شاشة rtx")}`
);
assert.equal(
  resolveInputToUrl("node.js tutorial", "google"),
  "https://www.google.com/search?q=node.js%20tutorial"
);

// Alternate real search engine routing
assert.equal(
  resolveInputToUrl("rust async", "duckduckgo"),
  "https://duckduckgo.com/?q=rust%20async"
);
assert.equal(
  resolveInputToUrl("rust async", "bing"),
  "https://www.bing.com/search?q=rust%20async"
);
assert.equal(
  resolveInputToUrl("rust async", "brave"),
  "https://search.brave.com/search?q=rust%20async"
);

// parseKovaSearchQuery
assert.deepEqual(
  parseKovaSearchQuery("https://www.google.com/search?q=%D9%8A%D9%88%D8%AA%D9%8A%D9%88%D8%A8&oq=test"),
  {
    isGoogleSearch: true,
    query: "يوتيوب",
    rawUrl: "https://www.google.com/search?q=%D9%8A%D9%88%D8%AA%D9%8A%D9%88%D8%A8&oq=test",
  }
);
assert.deepEqual(
  parseKovaSearchQuery("https://www.google.com.kw/search?q=speed+test"),
  {
    isGoogleSearch: true,
    query: "speed test",
    rawUrl: "https://www.google.com.kw/search?q=speed+test",
  }
);
assert.equal(parseKovaSearchQuery("https://accounts.google.com/"), null);
assert.equal(parseKovaSearchQuery("https://www.google.com/sorry/index?q=test"), null);
assert.equal(parseKovaSearchQuery("https://www.youtube.com/watch?v=123"), null);

console.log("SEARCH_URL_TESTS_PASSED");
