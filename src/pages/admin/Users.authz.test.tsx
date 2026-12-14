// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import { ADMIN_USER_MSG, type AdminUsersActor } from "../../lib/domain";
import type { AdminUser } from "../../lib/types";
import { adminActor, UserActionButtons, UserForm } from "./Users";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function person(partial: Partial<AdminUser> & Pick<AdminUser, "id" | "email" | "role">): AdminUser {
  return {
    full_name: "ტესტი",
    modules: ["sales"],
    reports: ["overview"],
    project_scope: [],
    can_export: true,
    can_view_pii: true,
    active: true,
    ...partial,
  };
}

const other: AdminUsersActor = { id: "id-super", email: "nino.super@biograpi.ge", profileEmail: "nino.super@biograpi.ge", role: "super_admin", active: true };
const owner: AdminUsersActor = { id: "id-protected", email: "g.dvali@biograpi.ge", profileEmail: "g.dvali@biograpi.ge", role: "super_admin", active: true };

const pendingProtected = person({ id: "id-protected", email: "G.dvali@biograpi.ge", role: "super_admin" });
const pendingOther = person({ id: "id-other", email: "nino.super@biograpi.ge", role: "super_admin" });
const pendingViewer = person({ id: "id-viewer", email: "viewer@biograpi.ge", role: "viewer" });

function buttonTag(html: string, label: string): string {
  const found = html.match(new RegExp(`<button\\b[^>]*>${label}</button>`));
  expect(found, label).toBeTruthy();
  return found![0];
}

function renderButtons(actor: AdminUsersActor, user: AdminUser) {
  return renderToStaticMarkup(createElement(UserActionButtons, {
    user,
    actor,
    linking: false,
    onEdit: () => {},
    onPassword: () => {},
    onLink: () => {},
    onResend: () => {},
    onToggleActive: () => {},
  }));
}

let root: Root | null = null;

async function mountForm(actor: AdminUsersActor, user?: AdminUser) {
  act(() => { root?.unmount(); });
  document.body.innerHTML = "";
  const host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(createElement(UserForm, {
      title: "წვდომის რედაქტირება",
      user,
      actor,
      onClose: () => {},
      onSave: async () => {},
      onDelete: async () => {},
    }));
  });
}

afterEach(() => {
  act(() => { root?.unmount(); });
  root = null;
  document.body.innerHTML = "";
});

describe("ადმინის მომხმარებლების ღილაკები", () => {
  it("გამომძახებლის იდენტობა სესიის Auth ელ-ფოსტაა", () => {
    const actor = adminActor(
      { id: "owner", email: "not-the-owner@biograpi.ge", role: "viewer", active: true },
      "G.DVALI@biograpi.ge",
    );
    expect(actor?.email).toBe("G.DVALI@biograpi.ge");
    expect(actor?.profileEmail).toBe("not-the-owner@biograpi.ge");
    const spoof = adminActor(
      { id: "spoof", email: "g.dvali@biograpi.ge", role: "super_admin", active: true },
      "attacker@biograpi.ge",
    );
    expect(spoof?.email).toBe("attacker@biograpi.ge");
    expect(spoof?.profileEmail).toBe("g.dvali@biograpi.ge");
  });

  it("სხვა სუპერ ადმინს დაცულ ანგარიშზე ბმული და ხელახლა გაგზავნა აქვს გამორთული", () => {
    const html = renderButtons(other, pendingProtected);
    expect(html).toContain(`title="${ADMIN_USER_MSG.superLink}"`);
    expect(buttonTag(html, "ბმული")).toContain("disabled");
    expect(buttonTag(html, "ხელახლა გაგზავნა")).toContain("disabled");
    expect(buttonTag(html, "პაროლი")).toContain("disabled");
    expect(html).toContain(`title="${ADMIN_USER_MSG.protectedPassword}"`);
    expect(html).not.toContain("გათიშვა");
  });

  it("სხვა სუპერ ადმინს მეორე სუპერ ადმინზეც ბმული აქვს გამორთული, დამკვირვებელზე კი ჩართული", () => {
    const blocked = renderButtons(other, pendingOther);
    expect(buttonTag(blocked, "ბმული")).toContain("disabled");
    expect(blocked).toContain(ADMIN_USER_MSG.superLink);
    expect(blocked).not.toContain("გათიშვა");

    const open = renderButtons(other, pendingViewer);
    expect(buttonTag(open, "ბმული")).not.toContain("disabled");
    expect(buttonTag(open, "ხელახლა გაგზავნა")).not.toContain("disabled");
    expect(buttonTag(open, "პაროლი")).not.toContain("disabled");
    expect(open).not.toContain(ADMIN_USER_MSG.superLink);
    expect(open).toContain("გათიშვა");
  });

  it("დაცულ სუპერ ადმინს საკუთარი ბმული შეუძლია, სხვისი სუპერ ადმინის კი არა", () => {
    const self = renderButtons(owner, pendingProtected);
    expect(buttonTag(self, "ბმული")).not.toContain("disabled");
    expect(buttonTag(self, "ხელახლა გაგზავნა")).not.toContain("disabled");

    const foreign = renderButtons(owner, pendingOther);
    expect(buttonTag(foreign, "ბმული")).toContain("disabled");
    expect(foreign).toContain(ADMIN_USER_MSG.superLink);
    expect(foreign).toContain("გათიშვა");
    expect(self).not.toContain("გათიშვა");
    const inactive = renderButtons(other, { ...pendingOther, active: false });
    expect(inactive).not.toContain("ჩართვა");
    const ownerTurnsOn = renderButtons(owner, { ...pendingOther, active: false });
    expect(ownerTurnsOn).toContain("ჩართვა");
  });

  it("როლის სია და წაშლა იკეტება იქ, სადაც სერვერი უარყოფს", async () => {
    await mountForm(other, pendingOther);
    expect(document.querySelector("select")).toBeNull();
    expect(document.body.textContent).not.toContain("მიმართულებები");
    expect([...document.querySelectorAll("button")].some((button) => button.textContent === "წაშლა")).toBe(false);

    await mountForm(owner, pendingOther);
    const allowedSelect = document.querySelector("select") as HTMLSelectElement;
    const allowedRemove = [...document.querySelectorAll("button")].find((button) => button.textContent === "წაშლა") as HTMLButtonElement;
    expect(allowedSelect.disabled).toBe(false);
    expect(allowedSelect.querySelector('option[value="super_admin"]')).toBeTruthy();
    expect(document.body.textContent).toContain("მიმართულებები");
    expect(allowedRemove.disabled).toBe(false);

    await mountForm(other, pendingProtected);
    expect(document.querySelector("select")).toBeNull();
    expect([...document.querySelectorAll("button")].some((button) => button.textContent === "წაშლა")).toBe(false);

    await mountForm(other, pendingViewer);
    const viewerSelect = document.querySelector("select") as HTMLSelectElement;
    const viewerRemove = [...document.querySelectorAll("button")].find((button) => button.textContent === "წაშლა") as HTMLButtonElement;
    expect(viewerSelect.disabled).toBe(false);
    expect(viewerSelect.querySelector('option[value="super_admin"]')).toBeNull();
    expect(viewerRemove.disabled).toBe(false);

    await mountForm(other);
    expect(document.querySelector("select")).toBeTruthy();
    expect(document.querySelector('option[value="super_admin"]')).toBeNull();
    await mountForm(owner);
    expect(document.querySelector('option[value="super_admin"]')).toBeTruthy();
  });
});
