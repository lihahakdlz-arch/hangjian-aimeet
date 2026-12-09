import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

/**
 * 杭见 AIMEET · 一键部署静态目录到 Netlify（读取环境变量 NETLIFY_AUTH_TOKEN，绝不落盘密钥）
 * 用法：
 *   node --use-env-proxy deploy-netlify.mjs [目录路径] [站点前缀名]
 */
const token = process.env.NETLIFY_AUTH_TOKEN;
if (!token) {
  console.error("缺少环境变量 NETLIFY_AUTH_TOKEN");
  process.exit(1);
}

const targetDir = path.resolve(process.argv[2] || "D:\\ai工作区\\Gemini\\杭见\\preview-v3");
const sitePrefix = process.argv[3] || "hangjian-aimeet";
const headers = { Authorization: `Bearer ${token}` };

function walkFiles(dir, base = dir) {
  let out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name.startsWith("_")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out = out.concat(walkFiles(full, base));
    else out.push({ rel: "/" + path.relative(base, full).replace(/\\/g, "/"), full });
  }
  return out;
}

const listRes = await fetch("https://api.netlify.com/api/v1/sites?per_page=100", { headers });
if (!listRes.ok) {
  console.error("Netlify 鉴权失败:", listRes.status, await listRes.text());
  process.exit(1);
}
const sites = await listRes.json();
let site = sites.find((s) => s.name && s.name.startsWith(sitePrefix));
if (!site) {
  const createRes = await fetch("https://api.netlify.com/api/v1/sites", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ name: `${sitePrefix}-${Math.random().toString(36).slice(2, 7)}` })
  });
  if (!createRes.ok) {
    console.error("建站失败:", createRes.status, await createRes.text());
    process.exit(1);
  }
  site = await createRes.json();
}

const allFiles = walkFiles(targetDir);
const filesDigest = {};
const bySha = new Map();
for (const f of allFiles) {
  const buf = fs.readFileSync(f.full);
  const sha1 = crypto.createHash("sha1").update(buf).digest("hex");
  filesDigest[f.rel] = sha1;
  bySha.set(sha1, { rel: f.rel, buf });
}

const depRes = await fetch(`https://api.netlify.com/api/v1/sites/${site.id}/deploys`, {
  method: "POST",
  headers: { ...headers, "Content-Type": "application/json" },
  body: JSON.stringify({ files: filesDigest })
});
const dep = await depRes.json();
if (!depRes.ok) {
  console.error("创建部署失败:", depRes.status, JSON.stringify(dep));
  process.exit(1);
}

for (const sha of dep.required || []) {
  const item = bySha.get(sha);
  if (!item) continue;
  const encPath = item.rel.slice(1).split("/").map(encodeURIComponent).join("/");
  const up = await fetch(`https://api.netlify.com/api/v1/deploys/${dep.id}/files/${encPath}`, {
    method: "PUT",
    headers: { ...headers, "Content-Type": "application/octet-stream" },
    body: item.buf
  });
  if (!up.ok) {
    console.error("上传失败:", item.rel, up.status, await up.text());
    process.exit(1);
  }
}

const liveUrl = site.ssl_url || `https://${site.name}.netlify.app`;
console.log("DEPLOY_SUCCESS");
console.log("SITE_NAME:", site.name);
console.log("LIVE_URL:", liveUrl);
console.log("FILES_UPLOADED:", (dep.required || []).length, "/", allFiles.length);
