import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8");

function sourceFiles(path: string): string[] {
  return readdirSync(path).flatMap((name) => {
    const entry = resolve(path, name);
    return statSync(entry).isDirectory()
      ? sourceFiles(entry)
      : /\.(?:ts|tsx|js|jsx)$/.test(name)
        ? [entry]
        : [];
  });
}

test("desktop, mobile, and footer staff login links use the production CRM safely", () => {
  const navbar = read("src/components/layout/Navbar.tsx");
  const footer = read("src/components/layout/Footer.tsx");

  assert.match(navbar, /const CRM_URL = "https:\/\/crm\.1stnmb\.com";/);
  assert.equal((navbar.match(/href=\{CRM_URL\}/g) ?? []).length, 2);
  assert.equal((navbar.match(/target="_blank"/g) ?? []).length, 2);
  assert.equal((navbar.match(/rel="noopener noreferrer"/g) ?? []).length, 2);

  const footerStaffLink = footer.match(
    /<a\s+([^>]*href="https:\/\/crm\.1stnmb\.com"[^>]*)>\s*Staff Login\s*<\/a>/,
  );
  assert.ok(footerStaffLink, "Footer staff login link is missing");
  assert.match(footerStaffLink[1], /href="https:\/\/crm\.1stnmb\.com"/);
  assert.match(footerStaffLink[1], /target="_blank"/);
  assert.match(footerStaffLink[1], /rel="noopener noreferrer"/);
});

test("user-facing website source does not reference the retired CRM host", () => {
  const retiredHost = "century-hollywood-crm.replit.app";
  for (const file of sourceFiles(resolve(root, "src"))) {
    assert.ok(
      !readFileSync(file, "utf8").includes(retiredHost),
      `${file} still references the retired CRM host`,
    );
  }
});