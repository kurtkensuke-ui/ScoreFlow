import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
const files = JSON.parse(
  readFileSync("dist/sw.js", "utf8").split("files=")[1].split(";")[0],
);
for (const f of [
  "/",
  "/manifest.webmanifest",
  "/icon192.png",
  "/icon512.png",
  "/maskable.png",
  "/apple-touch-icon.png",
  "/canon.pdf",
])
  assert(files.includes(f), f);
assert(!files.some((f) => /^\/(api|online)\//.test(f)));
for (const file of files)
  assert(readFileSync("dist" + (file === "/" ? "/index.html" : file)).length);
assert.equal(
  createHash("sha256")
    .update(readFileSync("dist/online/music_sheets_v4_float16.tflite"))
    .digest("hex"),
  "92ab7c34c27cb704d95f0cde247b3611d1563fdf1c114b9f9817abb18a7b6a93",
);
console.log("Verified", files.length, "offline files");
