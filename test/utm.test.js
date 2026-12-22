"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { parseTarget, buildCampaign, classifyLocation, sanitizeHistory, readHistory, writeHistory, isAllowedTag } = require("../app.js");
const allow = { source: new Set(["meta", "google"]), medium: new Set(["cpc", "qr"]), campaign: new Set(["vvk"]) };
const selected = { source: "meta", medium: "cpc", campaign: "vvk" };

test("valid destination retains unrelated query and puts UTMs before the fragment", () => {
    const out = buildCampaign("https://example.com/programme?lang=de#tickets", selected, allow);
    assert.equal(out.valid, true);
    assert.equal(out.url, "https://example.com/programme?lang=de&utm_source=meta&utm_medium=cpc&utm_campaign=vvk#tickets");
});
test("relative/fragment, malformed, non-web and credentials URLs fail closed", () => {
    for (const input of ["/programme#tickets", "#tickets", "", "not a url", "mailto:a@example.com", "javascript:alert(1)", "https://me:pass@example.com", "https://"]) {
        assert.equal(parseTarget(input), null, input);
        assert.equal(buildCampaign(input, selected, allow).url, "", input);
    }
});
test("bare domain gets HTTPS, valid port is supported", () => {
    assert.equal(buildCampaign("example.com:8443/path", {source:"meta"}, allow).url, "https://example.com:8443/path?utm_source=meta");
});
test("empty slots remove managed pre-existing UTMs; nonmanaged UTM fields retained", () => {
    const out = buildCampaign("https://example.com/?utm_source=old&utm_source=dup&UTM_MEDIUM=old&utm_content=creative#tickets", {medium:"qr"}, allow);
    assert.equal(out.url, "https://example.com/?utm_content=creative&utm_medium=qr#tickets");
    assert.equal(out.valid, true);
    const cleared = buildCampaign("https://example.com/?utm_source=old", {}, allow);
    assert.equal(cleared.valid, false);
    assert.equal(cleared.url, "https://example.com/");
});
test("tags are validated by exact category and value; malformed drops cannot become markup", () => {
    assert.equal(isAllowedTag("source", "meta", allow), true);
    assert.equal(isAllowedTag("source", "cpc", allow), false);
    assert.equal(isAllowedTag("__proto__", "meta", allow), false);
    const out = buildCampaign("https://example.com/", {source:"<invalid>"}, allow);
    assert.equal(out.valid, false);
    assert.equal(out.url, "https://example.com/");
});
test("copy requires URL and at least one recognized value", () => {
    assert.equal(buildCampaign("", selected, allow).valid, false);
    assert.equal(buildCampaign("example.com", {}, allow).valid, false);
});
test("location classification uses exact hostname, not matching string", () => {
    assert.equal(classifyLocation("https://zuerich.allianzcinema.ch/"), "zuerich");
    assert.equal(classifyLocation("https://basel.allianzcinema.ch/"), "basel");
    assert.equal(classifyLocation("https://www.allianzcinema.ch/"), "national");
    assert.equal(classifyLocation("https://zuerich.allianzcinema.ch.example.org/"), "custom");
    assert.equal(classifyLocation("https://example.com/?next=zuerich.allianzcinema.ch"), "custom");
});
test("corrupt/unavailable storage cannot prevent start", () => {
    assert.deepEqual(readHistory({getItem:()=>"{malformed"}), []);
    assert.deepEqual(readHistory({getItem:()=>"{\"bad\":true}"}), []);
    assert.deepEqual(readHistory(null), []);
    assert.equal(writeHistory(null, []), false);
    assert.equal(writeHistory({setItem(){throw Error("quota")}}, []), false);
});
test("history is normalized and capped; imported metadata does not override link values", () => {
    const item={id:11,url:"https://example.com/?utm_medium=cpc", source:"wrong", medium:"wrong",location:"zuerich",timestamp:"now"};
    let rows=sanitizeHistory([item,{id:1,url:"not a url"},null]);
    assert.equal(rows.length,1);
    assert.equal(rows[0].medium,"cpc");
    assert.equal(rows[0].source,null);
    assert.equal(rows[0].location,"custom");
    assert.equal(sanitizeHistory(Array.from({length:20},(_,i)=>({...item,id:i}))).length,15);
});
test("DOM rendering never interpolates HTML; pills use native keyboard-accessible buttons", () => {
    const src=fs.readFileSync(path.join(__dirname,"..","app.js"),"utf8");
    const html=fs.readFileSync(path.join(__dirname,"..","index.html"),"utf8");
    assert.ok(!/\binnerHTML\b/.test(src));
    assert.equal((html.match(/<button type="button" class="pill /g)||[]).length,25);
    assert.match(html,/id="btn-copy" class="btn btn-primary" disabled/);
    assert.match(html,/aria-describedby="url-error"/);
});
