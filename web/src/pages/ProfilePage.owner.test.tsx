import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "../test/server";
import { signIn } from "../test/parts";
import { failure, person, profile, serveProfile, services, store } from "../test/profile";
import { renderApp } from "../test/utils";
import type { Role } from "../lib/auth";

const desktopMatchMedia = window.matchMedia;

function wide(): void {
  window.matchMedia = ((query: string) => ({
    matches: query.includes("min-width: 1024px") || query.includes("min-width: 900px") || query.includes("prefers-reduced-motion"),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  window.matchMedia = desktopMatchMedia;
  vi.restoreAllMocks();
});

async function open(role: Role = "admin"): Promise<void> {
  signIn(role);
  renderApp("/settings/profile");
  await screen.findByRole("heading", { level: 1, name: "Profile" });
  await screen.findByRole("heading", { name: "Personal information" });
}
const card = (name: string): HTMLElement => screen.getByRole("region", { name });
const ownerProfile = (): ReturnType<typeof profile> => profile({ role: "admin" });

describe("who sees what", () => {
  it("should add Store and Danger zone to the nav and page for the owner only", async () => {
    wide();
    serveProfile({ profile: ownerProfile() });
    await open("admin");
    const nav = screen.getByRole("navigation", { name: "Settings sections" });
    expect(within(nav).getAllByRole("link").map((l) => l.textContent)).toEqual(["Profile", "Password & security", "Notifications", "Preferences", "Connected services", "Sessions", "Store", "Danger zone"]);
    expect(await screen.findByRole("region", { name: "Store" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Danger zone" })).toBeInTheDocument();
  });

  it("should leave both out for a manager, who still sees the mailbox status but cannot check it", async () => {
    wide();
    serveProfile({ profile: profile({ role: "manager" }) });
    await open("manager");
    const nav = screen.getByRole("navigation", { name: "Settings sections" });
    expect(within(nav).queryByRole("link", { name: "Store" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Danger zone" })).not.toBeInTheDocument();
    expect(await within(card("Connected services")).findByText("Connected")).toBeInTheDocument();
    expect(within(card("Connected services")).queryByRole("button", { name: "Check now" })).not.toBeInTheDocument();
  });

  it("should leave the mailbox tile out for a storekeeper, who cannot read it", async () => {
    serveProfile({ profile: profile({ role: "store" }) });
    server.use(http.get("/api/store/services", () => failure("You don't have permission to do this.", 403)));
    await open("store");
    const tiles = card("Connected services");
    expect(within(tiles).queryByText("Invoice mailbox")).not.toBeInTheDocument();
    expect(within(tiles).getByText("Label printer")).toBeInTheDocument();
  });
});

describe("connected services", () => {
  it("should show a connected mailbox with its address and when it was last checked", async () => {
    serveProfile({ profile: ownerProfile() });
    await open();
    const tiles = card("Connected services");
    expect(await within(tiles).findByText("invoices@accretion.test")).toBeInTheDocument();
    expect(within(tiles).getByText("Connected")).toBeInTheDocument();
    expect(within(tiles).getByText("Last checked 2 min ago")).toBeInTheDocument();
  });

  it("should say Needs attention with the reason, and Not connected with where to set it up", async () => {
    serveProfile({ profile: ownerProfile(), services: services({ error: "The password was refused." }) });
    await open();
    expect(await within(card("Connected services")).findByText("Needs attention")).toBeInTheDocument();
    expect(within(card("Connected services")).getByText("The password was refused.")).toBeInTheDocument();
  });

  it("should say Not connected, with no Check now, when the server has no mailbox set up", async () => {
    serveProfile({ profile: ownerProfile(), services: services({ configured: false, connected: false, address: null, lastCheckedAt: null }) });
    await open();
    const tiles = card("Connected services");
    expect(await within(tiles).findByText("Not connected")).toBeInTheDocument();
    expect(within(tiles).getByText("The mailbox is set up on the server by whoever installed the app.")).toBeInTheDocument();
    expect(within(tiles).queryByRole("button", { name: "Check now" })).not.toBeInTheDocument();
  });

  it("should check the mailbox now for the owner and say what it found", async () => {
    const sent = serveProfile({ profile: ownerProfile() });
    await open();
    await userEvent.click(await within(card("Connected services")).findByRole("button", { name: "Check now" }));
    expect(await screen.findByText("Read 2 mails and added 1 invoice.")).toBeInTheDocument();
    expect(sent.mailboxChecks).toBe(1);
  });

  it("should show WhatsApp as coming soon and needing a Meta business account", async () => {
    serveProfile();
    await open();
    const tiles = card("Connected services");
    expect(within(tiles).getByText("WhatsApp alerts")).toBeInTheDocument();
    expect(within(tiles).getByText("Coming soon")).toBeInTheDocument();
    expect(within(tiles).getByText("Needs a Meta business account.")).toBeInTheDocument();
  });

  it("should keep the label size in this browser, and print a test label that marks nothing", async () => {
    vi.spyOn(window, "print").mockImplementation(() => void window.dispatchEvent(new Event("afterprint")));
    let marked = 0;
    serveProfile();
    server.use(http.post("/api/labels/printed", () => ((marked += 1), failure("no"))));
    await open();
    const tiles = card("Connected services");
    const size = within(tiles).getByLabelText("Label size") as HTMLSelectElement;
    expect(within(size).getAllByRole("option").map((o) => o.textContent)).toEqual(["50 × 25 mm", "38 × 25 mm", "75 × 50 mm"]);
    await userEvent.selectOptions(size, "38 × 25 mm");
    expect(localStorage.getItem("labelSize")).toBe("38x25");
    await userEvent.click(within(tiles).getByRole("button", { name: "Print test label" }));
    const dialog = await screen.findByRole("dialog", { name: "Did the labels print correctly?" });
    expect(dialog).toHaveTextContent("A test label was sent to the printer");
    expect(document.querySelector(".label-sheet style")?.textContent).toContain("size: 38mm 25mm");
    expect(document.querySelector(".label-sheet .label")?.className).toContain("w-[38mm]");
    await userEvent.click(within(dialog).getByRole("button", { name: "Yes, it looks right" }));
    expect(await screen.findByText("Test label looks right")).toBeInTheDocument();
    expect(marked).toBe(0);
  });

  it("should tell a scanner from typing in the test field", async () => {
    serveProfile();
    await open();
    const field = within(card("Connected services")).getByLabelText("Test scanner");
    await userEvent.type(field, "SP-0142{Enter}", { delay: null });
    expect(await within(card("Connected services")).findByText("Scanner detected:")).toBeInTheDocument();
    expect(within(card("Connected services")).getByText("SP-0142")).toBeInTheDocument();
    await userEvent.type(field, "hello{Enter}", { delay: 120 });
    expect(await within(card("Connected services")).findByText(/looked like typing, not a scanner/)).toBeInTheDocument();
  });
});

describe("store details", () => {
  const box = (): HTMLElement => card("Store");

  it("should show the store details and keep Save off until something changes", async () => {
    serveProfile({ profile: ownerProfile() });
    await open();
    await screen.findByRole("region", { name: "Store" });
    expect(within(box()).getByRole("textbox", { name: /Store name/ })).toHaveValue("Accretion Industries");
    expect(within(box()).getByRole("textbox", { name: "GSTIN" })).toHaveValue("09ABCDE1234F1Z5");
    expect(within(box()).getByLabelText("Default service level")).toHaveValue("95");
    expect(within(box()).getByRole("button", { name: "Save changes" })).toBeDisabled();
    expect(within(box()).getByText(/Changing it is not available yet/)).toBeInTheDocument();
  });

  it("should save the changes, say so, and send numbers as numbers", async () => {
    const sent = serveProfile({ profile: ownerProfile() });
    await open();
    await screen.findByRole("region", { name: "Store" });
    const days = within(box()).getByRole("textbox", { name: /Dead-stock threshold/ });
    await userEvent.clear(days);
    await userEvent.type(days, "120");
    await userEvent.selectOptions(within(box()).getByLabelText("Default service level"), "97%");
    await userEvent.click(within(box()).getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Store details saved")).toBeInTheDocument();
    expect(sent.store).toEqual([store({ deadStockDays: 120, serviceLevel: 97 })]);
  });

  it("should check the name, the GSTIN and the days before sending", async () => {
    const sent = serveProfile({ profile: ownerProfile() });
    await open();
    await screen.findByRole("region", { name: "Store" });
    await userEvent.clear(within(box()).getByRole("textbox", { name: /Store name/ }));
    await userEvent.clear(within(box()).getByRole("textbox", { name: "GSTIN" }));
    await userEvent.type(within(box()).getByRole("textbox", { name: "GSTIN" }), "123");
    await userEvent.clear(within(box()).getByRole("textbox", { name: /Dead-stock threshold/ }));
    await userEvent.type(within(box()).getByRole("textbox", { name: /Dead-stock threshold/ }), "0");
    await userEvent.click(within(box()).getByRole("button", { name: "Save changes" }));
    expect(await within(box()).findByText("Enter the store name.")).toBeInTheDocument();
    expect(within(box()).getByText(/GSTIN should be 15 characters/)).toBeInTheDocument();
    expect(within(box()).getByText("Use a whole number of days, from 1 to 3650.")).toBeInTheDocument();
    expect(sent.store).toEqual([]);
  });

  it("should keep the values and show the server's words when saving fails", async () => {
    serveProfile({ profile: ownerProfile() });
    server.use(http.put("/api/store", () => failure("The store is busy. Try again soon.", 500)));
    await open();
    await screen.findByRole("region", { name: "Store" });
    await userEvent.type(within(box()).getByRole("textbox", { name: "Address" }), " Road");
    await userEvent.click(within(box()).getByRole("button", { name: "Save changes" }));
    expect(await within(box()).findByRole("alert")).toHaveTextContent("The store is busy. Try again soon.");
    expect(within(box()).getByRole("textbox", { name: "Address" })).toHaveValue("Kashipur, Uttarakhand Road");
  });
});

describe("danger zone", () => {
  const box = (): HTMLElement => card("Danger zone");

  it("should explain why Delete is off for the only owner", async () => {
    serveProfile({ profile: ownerProfile() });
    await open();
    await screen.findByRole("region", { name: "Danger zone" });
    await waitFor(() => expect(within(box()).getByText(/You are the only owner/)).toBeInTheDocument());
    const del = within(box()).getByRole("button", { name: "Delete my account" });
    expect(del).toBeDisabled();
    expect(del).toHaveAccessibleDescription(/only owner/);
  });

  it("should delete after typing DELETE when there is a second owner", async () => {
    const sent = serveProfile({
      profile: ownerProfile(),
      people: [person({ id: "u1", name: "Asha Rao", role: "admin" }), person({ id: "u2", name: "Second Owner", role: "admin" })],
    });
    await open();
    await screen.findByRole("region", { name: "Danger zone" });
    const del = within(box()).getByRole("button", { name: "Delete my account" });
    await waitFor(() => expect(del).toBeEnabled());
    await userEvent.click(del);
    const dialog = await screen.findByRole("dialog", { name: "Delete your account?" });
    expect(dialog).toHaveTextContent("This removes your access. Your past approvals and stock movements stay in the records under your name.");
    const confirm = within(dialog).getByRole("button", { name: "Delete account" });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Type DELETE to confirm" }), "delete");
    expect(confirm).toBeDisabled();
    await userEvent.clear(within(dialog).getByRole("textbox", { name: "Type DELETE to confirm" }));
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Type DELETE to confirm" }), "DELETE");
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    expect(await screen.findByText("Your account was deleted.")).toBeInTheDocument();
    expect(sent.deleted).toBe(1);
  });

  it("should show the server's reason and keep the dialog open when delete fails", async () => {
    serveProfile({ profile: ownerProfile(), people: [person({ id: "u1", role: "admin" }), person({ id: "u2", role: "admin" })] });
    server.use(http.delete("/api/me", () => failure("You are the only owner. Transfer the owner role to someone first.", 409)));
    await open();
    const del = await within(await screen.findByRole("region", { name: "Danger zone" })).findByRole("button", { name: "Delete my account" });
    await waitFor(() => expect(del).toBeEnabled());
    await userEvent.click(del);
    const dialog = await screen.findByRole("dialog", { name: "Delete your account?" });
    await userEvent.type(within(dialog).getByRole("textbox", { name: "Type DELETE to confirm" }), "DELETE");
    await userEvent.click(within(dialog).getByRole("button", { name: "Delete account" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("only owner");
  });

  it("should hand the owner role to a manager with the password", async () => {
    const sent = serveProfile({ profile: ownerProfile() });
    await open();
    await screen.findByRole("region", { name: "Danger zone" });
    await userEvent.click(await within(box()).findByRole("button", { name: "Transfer owner role" }));
    const dialog = await screen.findByRole("dialog", { name: "Transfer the owner role" });
    const go = within(dialog).getByRole("button", { name: "Transfer owner role" });
    expect(go).toBeDisabled();
    await userEvent.selectOptions(within(dialog).getByLabelText("New owner"), "Imran Khan");
    await userEvent.type(within(dialog).getByLabelText("Your password"), "my-password-1");
    await userEvent.click(go);
    expect(await screen.findByText("Imran Khan is now the owner. Please sign in again.")).toBeInTheDocument();
    expect(sent.transfer).toEqual([{ userId: "u9", password: "my-password-1" }]);
  });

  it("should show a wrong password under the dialog and offer no transfer when there is no manager", async () => {
    serveProfile({ profile: ownerProfile() });
    server.use(http.post("/api/me/transfer-admin", () => failure("That isn't your password.")));
    await open();
    await screen.findByRole("region", { name: "Danger zone" });
    await userEvent.click(await within(box()).findByRole("button", { name: "Transfer owner role" }));
    const dialog = await screen.findByRole("dialog", { name: "Transfer the owner role" });
    await userEvent.selectOptions(within(dialog).getByLabelText("New owner"), "Imran Khan");
    await userEvent.type(within(dialog).getByLabelText("Your password"), "wrong");
    await userEvent.click(within(dialog).getByRole("button", { name: "Transfer owner role" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("That isn't your password.");
  });

  it("should turn Transfer off when there is no active manager to hand it to", async () => {
    serveProfile({ profile: ownerProfile(), people: [person({ id: "u1", name: "Asha Rao", role: "admin" })] });
    await open();
    await screen.findByRole("region", { name: "Danger zone" });
    await waitFor(() => expect(within(box()).getByRole("button", { name: "Transfer owner role" })).toBeDisabled());
  });
});

describe("profile photo", () => {
  it("should offer Upload photo, and Remove photo only when there is one", async () => {
    serveProfile();
    await open("manager");
    fireEvent.click(screen.getByRole("button", { name: "Change profile photo" }));
    expect(within(await screen.findByRole("menu")).getAllByRole("menuitem").map((i) => i.textContent)).toEqual(["Upload photo"]);
  });

  it("should show the photo, and remove it with a toast", async () => {
    const sent = serveProfile({ profile: profile({ hasAvatar: true }) });
    await open("manager");
    await waitFor(() => expect(document.querySelector("[role='img'] img")).not.toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Change profile photo" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Remove photo" }));
    expect(await screen.findByText("Photo removed")).toBeInTheDocument();
    expect(sent.avatar.removed).toBe(1);
  });

  it("should refuse a file that is not a JPG, PNG or WebP, or is over 5 MB, before any dialog", async () => {
    serveProfile();
    await open("manager");
    const input = document.querySelector("input[type='file']") as HTMLInputElement;
    await userEvent.setup({ applyAccept: false }).upload(input, new File(["x"], "doc.pdf", { type: "application/pdf" }));
    expect(await screen.findByText("Use a JPG, PNG or WebP photo.")).toBeInTheDocument();
    await userEvent.setup({ applyAccept: false }).upload(input, new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.png", { type: "image/png" }));
    expect(await screen.findByText("Use a photo under 5 MB.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Crop your photo" })).not.toBeInTheDocument();
  });
});
