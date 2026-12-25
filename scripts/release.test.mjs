import assert from "node:assert/strict";
import test from "node:test";
import { validateManifest } from "./release.mjs";

const valid = {
  schemaVersion: 1,
  environment: "production",
  release: { platform: "v0.1.0", web: "v0.2.3", infrastructure: "v0.1.0" },
  images: {
    platform: "ghcr.io/oliumbi/platform:v0.1.0",
    studio: "ghcr.io/oliumbi/web-studio:v0.2.3",
    jublawoma: "ghcr.io/oliumbi/web-jublawoma:v0.2.3",
    unclet: "ghcr.io/oliumbi/web-unclet:v0.2.3",
    zelglihof: "ghcr.io/oliumbi/web-zelglihof:v0.2.3",
    oliumbi: "ghcr.io/oliumbi/web-oliumbi:v0.2.3",
    caddy: "ghcr.io/oliumbi/infrastructure-caddy:v0.1.0",
  },
};

test("accepts a complete pinned manifest", () => {
  assert.deepEqual(validateManifest(valid), []);
});

test("rejects mutable or malformed tags", () => {
  const manifest = structuredClone(valid);
  manifest.images.platform = "ghcr.io/oliumbi/platform:latest";
  assert.match(validateManifest(manifest).join("; "), /images\.platform must be/);
});

test("rejects mismatched release version", () => {
  const manifest = structuredClone(valid);
  manifest.images.studio = "ghcr.io/oliumbi/web-studio:v0.9.9";
  assert.match(validateManifest(manifest).join("; "), /does not match release\.web/);
});

test("rejects missing images and unknown keys", () => {
  const manifest = structuredClone(valid);
  delete manifest.images.unclet;
  manifest.images.extra = "ghcr.io/oliumbi/extra:v0.1.0";
  const problems = validateManifest(manifest).join("; ");
  assert.match(problems, /images\.unclet is missing/);
  assert.match(problems, /unknown image key extra/);
});
