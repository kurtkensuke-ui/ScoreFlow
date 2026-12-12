import { cpSync, readdirSync, writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
for (const dir of ["cmaps", "standard_fonts", "wasm"])
  cpSync("node_modules/pdfjs-dist/" + dir, "dist/" + dir, { recursive: true });
const files = readdirSync("dist", { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name !== "sw.js")
  .map((f) =>
    ("/" + f.parentPath.slice(5) + "/" + f.name)
      .replaceAll("\\", "/")
      .replaceAll("//", "/"),
  );
const key =
  "sf-" +
  createHash("sha256")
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
    JSON.stringify(["/", ...files]) +
    ";\n" +
    readFileSync("service-worker.js", "utf-8"),
);
