import { describe, expect, it, vi } from "vitest";

vi.mock("./supabase", () => ({ supabase: {} }));

import { linkState } from "./share";
import type { ShareLink } from "./share";

const base = {
  token: "00000000-0000-0000-0000-000000000001",
  photo_id: "p",
  owner_id: "o",
  created_at: "2026-01-01T00:00:00Z",
  expires_at: null,
  revoked_at: null,
  allow_download: false,
};
const link = (extra: Partial<ShareLink>): ShareLink =>
  ({ ...base, ...extra }) as ShareLink;
const now = Date.parse("2026-06-01T00:00:00Z");

describe("linkState", () => {
  it("is active when it never expires", () => {
    expect(linkState(link({}), now)).toBe("active");
  });

  it("is active before its expiry and expired after it", () => {
    expect(linkState(link({ expires_at: "2026-07-01T00:00:00Z" }), now)).toBe(
      "active",
    );
    expect(linkState(link({ expires_at: "2026-05-01T00:00:00Z" }), now)).toBe(
      "expired",
    );
  });

  it("is off once turned off, even if it hasn't expired", () => {
    expect(
      linkState(
        link({
          revoked_at: "2026-02-01T00:00:00Z",
          expires_at: "2026-07-01T00:00:00Z",
        }),
        now,
      ),
    ).toBe("off");
  });
});
