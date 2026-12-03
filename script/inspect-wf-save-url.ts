import fs from "fs";

const t = fs.readFileSync("tmp-wf-customer-shipentry.html", "utf8");
const start = t.indexOf("function SaveAWB");
const chunk = t.slice(start, start + 20000);
const urls = [...chunk.matchAll(/url\s*:\s*["']([^"']+)["']/g)].map((m) => m[1]);
console.log("urls in SaveAWB region", urls);

const ajaxIdx = chunk.indexOf("$.ajax");
console.log(chunk.slice(ajaxIdx, ajaxIdx + 3000));

const dataIdx = chunk.indexOf("SaveAWB_Data");
console.log("\n--- around submit ---");
const submit = t.slice(t.indexOf("btnAWBDetail_Save"), t.indexOf("btnAWBDetail_Save") + 2500);
console.log(submit);

// Find form post target
const formPosts = [...t.matchAll(/action=["']([^"']+)["']/gi)].map((m) => m[1]).filter((u) => /Ship|Awb|Save/i.test(u));
console.log("form actions", [...new Set(formPosts)].slice(0, 20));
