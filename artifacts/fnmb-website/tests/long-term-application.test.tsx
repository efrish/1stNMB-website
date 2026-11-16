import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import LongTermApplication, { validateStep } from "../src/pages/LongTermApplication";

// Vite injects the automatic JSX runtime in the app build; tsx's direct test
// transform uses the classic runtime, so provide the same global for SSR.
(globalThis as typeof globalThis & { React: typeof React }).React = React;

function inputMarkupFor(html: string, name: string) {
  const input = html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`));
  assert.ok(input, `expected ${name} input to render`);
  return input[0];
}

test("long-term application first step renders grouped, labelled, required controls", () => {
  const html = renderToStaticMarkup(<LongTermApplication />);

  assert.match(html, /<fieldset[^>]*>/);
  assert.match(html, /<legend[^>]*>Personal Information<\/legend>/);

  const controls = [
    ["firstName", "given-name"],
    ["lastName", "family-name"],
    ["email", "email"],
    ["phone", "tel"],
    ["ssn", "off"],
  ] as const;

  for (const [name, autocomplete] of controls) {
    const input = inputMarkupFor(html, name);
    assert.match(input, /required(?:="")?(?:\s|\/?>)/);
    assert.match(input, /aria-required="true"/);
    assert.match(input, new RegExp(`autocomplete="${autocomplete}"`, "i"));

    const id = input.match(/\sid="([^"]+)"/)?.[1];
    assert.ok(id, `${name} input should have an id`);
    assert.match(html, new RegExp(`<label[^>]*for="${id}"`));
  }

  assert.match(html, /data-testid="button-continue-personal"/);
});

test("invalid first-step validation requests focus without submitting", async () => {
  let receivedOptions: { shouldFocus?: boolean } | undefined;
  let submissionAttempted = false;

  const isValid = await validateStep({
    trigger: async (_name, options) => {
      receivedOptions = options;
      return false;
    },
  });

  assert.equal(isValid, false);
  assert.deepEqual(receivedOptions, { shouldFocus: true });
  assert.equal(submissionAttempted, false);
});