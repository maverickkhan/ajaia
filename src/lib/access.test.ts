import { describe, expect, it } from "vitest";
import {
  can,
  resolveAccess,
  validateShareTarget,
  type AccessLevel,
  type DocAction,
} from "./access";

/**
 * These are the authorization rules of the whole app, and they are testable
 * without a database or a single mock because access.ts deliberately keeps the
 * decision in pure functions and lets requireDocumentAccess do nothing but feed
 * them rows. A regression here is a privilege escalation, not a UI bug.
 */

const ALICE = "alice";
const BOB = "bob";
const MALLORY = "mallory";
const doc = { ownerId: ALICE };

describe("resolveAccess — who a document belongs to", () => {
  it("grants the owner owner-level access", () => {
    expect(resolveAccess(doc, [], ALICE)).toBe("owner");
  });

  it("grants a user named in the share list editor-level access, never owner", () => {
    expect(resolveAccess(doc, [BOB], BOB)).toBe("editor");
  });

  it("denies a user who is neither the owner nor shared with", () => {
    expect(resolveAccess(doc, [BOB], MALLORY)).toBeNull();
  });

  it("denies every non-owner when the document has no shares at all", () => {
    expect(resolveAccess(doc, [], BOB)).toBeNull();
    expect(resolveAccess(doc, [], MALLORY)).toBeNull();
  });

  it("keeps the owner an owner even if a stray share row names them", () => {
    // Ownership must win the comparison, otherwise a self-share row — which
    // validateShareTarget rejects, but which nothing in the database forbids —
    // would silently demote the owner and lock them out of share and delete.
    expect(resolveAccess(doc, [ALICE, BOB], ALICE)).toBe("owner");
  });

  it("matches user ids exactly rather than by prefix or case", () => {
    expect(resolveAccess(doc, ["bobby"], BOB)).toBeNull();
    expect(resolveAccess({ ownerId: "Alice" }, [], ALICE)).toBeNull();
  });
});

describe("can — the capability matrix", () => {
  const ACTIONS: DocAction[] = ["read", "edit", "share", "delete"];

  // The whole matrix in one table so a new action or level cannot be added
  // without a deliberate decision about what it means for an editor.
  const EXPECTED: Record<AccessLevel, Record<DocAction, boolean>> = {
    owner: { read: true, edit: true, share: true, delete: true },
    editor: { read: true, edit: true, share: false, delete: false },
  };

  for (const level of Object.keys(EXPECTED) as AccessLevel[]) {
    for (const action of ACTIONS) {
      const expected = EXPECTED[level][action];
      it(`a ${level} ${expected ? "may" : "may NOT"} ${action}`, () => {
        expect(can(level, action)).toBe(expected);
      });
    }
  }

  it("an owner holds every capability", () => {
    expect(ACTIONS.every((action) => can("owner", action))).toBe(true);
  });

  it("an editor cannot share — a collaborator cannot hand the document on", () => {
    expect(can("editor", "share")).toBe(false);
  });

  it("an editor cannot unshare — a collaborator cannot revoke the owner or anyone else", () => {
    // Unshare is authorized as "share": one capability covers both directions,
    // so this assertion is what stops an invited editor from ejecting every
    // other collaborator from a document that is not theirs.
    expect(can("editor", "share")).toBe(false);
  });

  it("an editor cannot delete — a collaborator cannot destroy work they do not own", () => {
    expect(can("editor", "delete")).toBe(false);
  });

  it("an editor can still read and edit, which is the entire point of a share", () => {
    expect(can("editor", "read")).toBe(true);
    expect(can("editor", "edit")).toBe(true);
  });
});

describe("validateShareTarget — who may be added to a document", () => {
  it("denies an editor attempting to share, before the target is even considered", () => {
    // 'denied' rather than 'ok' even though bob is a legitimate new target:
    // the level check has to come first, or an editor learns which user ids
    // exist by reading the outcome.
    expect(validateShareTarget("editor", BOB, MALLORY, [BOB])).toBe("denied");
  });

  it("denies an editor even when they are re-sharing someone already on the document", () => {
    expect(validateShareTarget("editor", BOB, BOB, [BOB])).toBe("denied");
  });

  it("reports an owner sharing with themselves as 'self' instead of writing a self-share row", () => {
    expect(validateShareTarget("owner", ALICE, ALICE, [])).toBe("self");
  });

  it("reports re-sharing an existing collaborator as a no-op rather than an error", () => {
    expect(validateShareTarget("owner", ALICE, BOB, [BOB])).toBe("noop");
  });

  it("allows an owner to share with a user who is not on the document yet", () => {
    expect(validateShareTarget("owner", ALICE, BOB, [])).toBe("ok");
    expect(validateShareTarget("owner", ALICE, MALLORY, [BOB])).toBe("ok");
  });

  it("checks the caller's own id, not the owner id, when detecting a self-share", () => {
    // The caller id passed in comes from the session, never from the client;
    // this pins that the rule is about the acting user.
    expect(validateShareTarget("owner", ALICE, BOB, [])).toBe("ok");
    expect(validateShareTarget("owner", BOB, BOB, [])).toBe("self");
  });
});
