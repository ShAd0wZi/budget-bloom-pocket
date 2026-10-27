const fs = require("fs");
const path = require("path");

const publicDir = path.resolve(__dirname, "../.output/public");
const indexPath = path.join(publicDir, "index.html");
const assetsDir = path.join(publicDir, "assets");

if (!fs.existsSync(publicDir)) {
  console.log("No .output/public directory found");
  process.exit(0);
}

if (fs.existsSync(indexPath)) {
  const content = fs.readFileSync(indexPath, "utf8");
  if (content.includes("<script type=\"module\"") && content.includes("<div id=\"root\">")) {
    console.log(".output/public/index.html is already valid for native APK build.");
    process.exit(0);
  }
}

if (!fs.existsSync(assetsDir)) {
  console.log("No assets directory found in .output/public");
  process.exit(0);
}

const files = fs.readdirSync(assetsDir);
const cssFile = files.find((f) => f.startsWith("styles-") && f.endsWith(".css")) || "";
const jsFile = files.find((f) => f.startsWith("index-") && f.endsWith(".js")) || "";

const htmlContent = `<!DOCTYPE html>
<html lang="en" class="dark">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>Ledgerly</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      rel="stylesheet"
      href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&family=Sora:wght@600;700;800&display=swap"
    />
    <link rel="icon" href="/favicon.ico" type="image/x-icon" />
    ${cssFile ? `<link rel="stylesheet" href="/assets/${cssFile}" />` : ""}
  </head>
  <body>
    <div id="root"></div>
    ${jsFile ? `<script type="module" src="/assets/${jsFile}"></script>` : ""}
  </body>
</html>
`;

fs.writeFileSync(indexPath, htmlContent, "utf8");
console.log("Prepared .output/public/index.html for native APK build.");
