import { MINECRAFT_IMAGE, TRAEFIK_IMAGE } from "../../cdk/config/images";

const GHCR_PREFIX = "ghcr.io/";

test("traefik image uses ghcr", () => {
  expect(TRAEFIK_IMAGE.startsWith(GHCR_PREFIX)).toBe(true);
});

test("traefik image has semver tag", () => {
  expect(TRAEFIK_IMAGE.split(":").pop()).toMatch(/^v\d+\.\d+\.\d+$/);
});

test("minecraft image uses ghcr", () => {
  expect(MINECRAFT_IMAGE.startsWith(GHCR_PREFIX)).toBe(true);
});

test("minecraft image has versioned tag", () => {
  expect(MINECRAFT_IMAGE.split(":").pop()).toMatch(/^\d{4}\.\d+\.\d+-java\d+$/);
});
