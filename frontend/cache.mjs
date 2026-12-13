import { cpSync, readdirSync, writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
for (const dir of ["cmaps", "standard_fonts", "wasm"])
  cpSync("node_modules/pdfjs-dist/" + dir, "dist/" + dir, { recursive: true });
for (const ext of ["js", "wasm"]) {
  const name = "litert_wasm_compat_internal." + ext;
  cpSync("node_modules/@litertjs/core/wasm/" + name, "dist/online/" + name);
}
const files = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name !== "sw.js")
  .map((f) =>
    ("/" + f.parentPath.slice(5) + "/" + f.name)
      .replaceAll("\\", "/")
      .replaceAll("//", "/"),
  )
  .filter((path) => !path.startsWith("/online/") && !path.endsWith(".zip"));
const key =
  "sf-" +
  createHash("sha256")
    .update(readFileSync("service-worker.js"))
    .update(
      files
        .map((f) =>
          createHash("sha256")
            .update(readFileSync("dist" + f))
            .digest("hex"),
        )
        .join(","),
    )
    .digest("hex")
    .slice(0, 15);
writeFileSync(
  "dist/sw.js",
  "const key=" +
    JSON.stringify(key) +
    ",files=" +
    JSON.stringify(files.map((f) => (f === "/index.html" ? "/" : f))) +
    ";\n" +
    readFileSync("service-worker.js", "utf-8"),
);
