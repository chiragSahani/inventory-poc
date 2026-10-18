import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http } from "msw";
import { afterEach, describe, expect, it } from "vitest";
import { server } from "../test/server";
import { signIn } from "../test/parts";
import { failure, notifications, profile, serveProfile, session } from "../test/profile";
import { renderApp } from "../test/utils";
import type { Role } from "../lib/auth";

const desktopMatchMedia = window.matchMedia;

/** The test setup treats only 900px as wide. This makes 1024px wide too, for the two-column layout. */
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
afterEach(() => {
  window.matchMedia = desktopMatchMedia;
});

async function open(role: Role = "manager"): Promise<void> {
  signIn(role);
  renderApp("/settings/profile");
  await screen.findByRole("heading", { level: 1, name: "Profile" });
  await screen.findByRole("heading", { name: "Personal information" });
}

const card = (name: string): HTMLElement => screen.getByRole("region", { name });

describe("profile page: shell and header", () => {
  it("should show the breadcrumb, title, subtitle, and your name, email, role and join date", async () => {
    serveProfile();
    await open();
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toHaveTextContent("Settings/Profile");
    expect(screen.getByText("Your details, password, notifications and the services the store is connected to.")).toBeInTheDocument();
    const header = screen.getByRole("region", { name: "Your profile" });
    expect(within(header).getByRole("heading", { name: "Asha Rao" })).toBeInTheDocument();
    expect(within(header).getByText("asha.rao@accretion.test")).toBeInTheDocument();
    expect(within(header).getByText("Manager")).toBeInTheDocument();
    expect(within(header).getByText("Member since Sep 2026")).toBeInTheDocument();
    expect(header.querySelector("[aria-hidden='true']")).not.toBeNull();
  });

  it("should call the owner Owner", async () => {
    serveProfile({ profile: profile({ role: "admin" }) });
    await open("admin");
    expect(within(screen.getByRole("region", { name: "Your profile" })).getByText("Owner")).toBeInTheDocument();
  });

  it("should list the sections in a sticky nav on a wide screen and mark the current one", async () => {
    wide();
    serveProfile();
    await open();
    const nav = screen.getByRole("navigation", { name: "Settings sections" });
    expect(within(nav).getAllByRole("link").map((l) => l.textContent)).toEqual(["Profile", "Password & security", "Notifications", "Preferences", "Connected services", "Sessions"]);
    expect(within(nav).getByRole("link", { name: "Profile" })).toHaveAttribute("aria-current", "location");
    await userEvent.click(within(nav).getByRole("link", { name: "Preferences" }));
    expect(within(nav).getByRole("link", { name: "Preferences" })).toHaveAttribute("aria-current", "location");
    expect(within(nav).getByRole("link", { name: "Profile" })).not.toHaveAttribute("aria-current");
  });

  it("should use a row that scrolls sideways for the sections on a phone", async () => {
    serveProfile();
    await open();
    const group = screen.getByRole("radiogroup", { name: "Jump to a section" });
    expect(within(group).getAllByRole("radio")).toHaveLength(6);
  });

  it("should show the server's message with a retry when the profile can't load", async () => {
    server.use(http.get("/api/me", () => failure("The store is busy. Try again soon.", 500)));
    signIn("manager");
    renderApp("/settings/profile");
    expect(await screen.findByRole("alert")).toHaveTextContent("The store is busy. Try again soon.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

describe("profile page: personal information", () => {
  it("should fill the form, lock the email and keep Save and Cancel off until something changes", async () => {
    serveProfile();
    await open();
    const personal = card("Personal information");
    expect(within(personal).getByRole("textbox", { name: /First name/ })).toHaveValue("Asha");
    expect(within(personal).getByRole("textbox", { name: /Last name/ })).toHaveValue("Rao");
    expect(within(personal).getByRole("textbox", { name: "Phone" })).toHaveValue("9800000001");
    expect(within(personal).getByText("+91")).toBeInTheDocument();
    expect(within(personal).getByText("Used for WhatsApp alerts.")).toBeInTheDocument();
    const email = within(personal).getByRole("textbox", { name: "Email" });
    expect(email).toHaveAttribute("readonly");
    expect(within(personal).getByText("Your sign-in address. Ask an admin to change it.")).toBeInTheDocument();
    expect(within(personal).getByRole("button", { name: "Save changes" })).toBeDisabled();
    expect(within(personal).getByRole("button", { name: "Cancel" })).toBeDisabled();
  });

  it("should say there are unsaved changes, then undo them with Cancel", async () => {
    serveProfile();
    await open();
    const personal = card("Personal information");
    await userEvent.type(within(personal).getByRole("textbox", { name: "Job title" }), "Store manager");
    expect(within(personal).getByText("You have unsaved changes")).toBeInTheDocument();
    expect(within(personal).getByRole("button", { name: "Save changes" })).toBeEnabled();
    await userEvent.click(within(personal).getByRole("button", { name: "Cancel" }));
    expect(within(personal).getByRole("textbox", { name: "Job title" })).toHaveValue("");
    expect(within(personal).queryByText("You have unsaved changes")).not.toBeInTheDocument();
  });

  it("should save, then say Profile updated and show the new name", async () => {
    const sent = serveProfile();
    await open();
    const personal = card("Personal information");
    const last = within(personal).getByRole("textbox", { name: /Last name/ });
    await userEvent.clear(last);
    await userEvent.type(last, "Sharma");
    await userEvent.type(within(personal).getByRole("textbox", { name: "Job title" }), "Store manager");
    await userEvent.click(within(personal).getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Profile updated")).toBeInTheDocument();
    expect(sent.profile).toEqual([{ firstName: "Asha", lastName: "Sharma", phone: "9800000001", jobTitle: "Store manager" }]);
    await waitFor(() => expect(within(screen.getByRole("region", { name: "Your profile" })).getByRole("heading", { name: "Asha Sharma" })).toBeInTheDocument());
    // The card is drawn again from the saved profile, so look it up again.
    expect(within(card("Personal information")).getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  it("should show an error under the field and send nothing when a name is blank or the phone is wrong", async () => {
    const sent = serveProfile();
    await open();
    const personal = card("Personal information");
    const first = within(personal).getByRole("textbox", { name: /First name/ });
    await userEvent.clear(first);
    await userEvent.clear(within(personal).getByRole("textbox", { name: "Phone" }));
    await userEvent.type(within(personal).getByRole("textbox", { name: "Phone" }), "12345");
    await userEvent.click(within(personal).getByRole("button", { name: "Save changes" }));
    expect(await within(personal).findByText("Enter your first name.")).toBeInTheDocument();
    expect(within(personal).getByText("Enter 10 digits, or the number with its country code.")).toBeInTheDocument();
    expect(first).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(first).toHaveFocus());
    expect(sent.profile).toEqual([]);
  });

  it("should put the server's phone message under the phone field when the number is taken", async () => {
    serveProfile();
    server.use(http.patch("/api/me", () => failure("Another person already uses that phone number.", 409)));
    await open();
    const personal = card("Personal information");
    await userEvent.type(within(personal).getByRole("textbox", { name: "Job title" }), "x");
    await userEvent.click(within(personal).getByRole("button", { name: "Save changes" }));
    expect(await within(personal).findByText("Another person already uses that phone number.")).toBeInTheDocument();
    expect(within(personal).getByRole("textbox", { name: "Phone" })).toHaveAttribute("aria-invalid", "true");
  });

  it("should keep every value and show an alert when saving fails for another reason", async () => {
    serveProfile();
    server.use(http.patch("/api/me", () => failure("The store is busy. Try again soon.", 500)));
    await open();
    const personal = card("Personal information");
    await userEvent.type(within(personal).getByRole("textbox", { name: "Job title" }), "Store manager");
    await userEvent.click(within(personal).getByRole("button", { name: "Save changes" }));
    expect(await within(personal).findByRole("alert")).toHaveTextContent("The store is busy. Try again soon.");
    expect(within(personal).getByRole("textbox", { name: "Job title" })).toHaveValue("Store manager");
  });

  it("should warn before the tab closes while there are unsaved changes, and not otherwise", async () => {
    serveProfile();
    await open();
    const quiet = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(quiet);
    expect(quiet.defaultPrevented).toBe(false);
    await userEvent.type(within(card("Personal information")).getByRole("textbox", { name: "Job title" }), "x");
    const warned = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(warned);
    expect(warned.defaultPrevented).toBe(true);
  });
});

describe("profile page: password and security", () => {
  const security = (): HTMLElement => card("Password & security");
  const type = async (name: string, text: string): Promise<void> => userEvent.type(within(security()).getByLabelText(name), text);

  it("should show the three rules as words with a done or not-yet mark, and a strength meter", async () => {
    serveProfile();
    await open();
    const rules = within(security()).getByRole("list", { name: "" });
    expect(rules).toBeInTheDocument();
    await type("New password", "short");
    expect(within(security()).getByText("At least 10 characters").parentElement).toHaveTextContent("(not yet)");
    expect(within(security()).getByRole("meter", { name: "Password strength: weak" })).toBeInTheDocument();
    await userEvent.clear(within(security()).getByLabelText("New password"));
    await type("New password", "grey-lorry-parks-here");
    expect(within(security()).getByText("At least 10 characters").parentElement).toHaveTextContent("(done)");
    expect(within(security()).getByRole("meter", { name: "Password strength: strong" })).toBeInTheDocument();
  });

  it("should say weak for your email or a common password, fair for a good short one", async () => {
    serveProfile();
    await open();
    const field = within(security()).getByLabelText("New password");
    await userEvent.type(field, "password123");
    expect(within(security()).getByRole("meter", { name: "Password strength: weak" })).toBeInTheDocument();
    await userEvent.clear(field);
    await userEvent.type(field, "xx-asha.rao-xx");
    expect(within(security()).getByRole("meter", { name: "Password strength: weak" })).toBeInTheDocument();
    await userEvent.clear(field);
    await userEvent.type(field, "grey-lorry-9");
    expect(within(security()).getByRole("meter", { name: "Password strength: fair" })).toBeInTheDocument();
  });

  it("should show and hide a password with its eye button", async () => {
    serveProfile();
    await open();
    const field = within(security()).getByLabelText("Current password");
    expect(field).toHaveAttribute("type", "password");
    await userEvent.click(within(security()).getByRole("button", { name: "Show current password" }));
    expect(field).toHaveAttribute("type", "text");
    expect(within(security()).getByRole("button", { name: "Hide current password" })).toHaveAttribute("aria-pressed", "true");
  });

  it("should keep Update off until the rules are met and the two passwords match", async () => {
    serveProfile();
    await open();
    const update = within(security()).getByRole("button", { name: "Update password" });
    expect(update).toBeDisabled();
    await type("Current password", "old-password-1");
    await type("New password", "grey-lorry-parks-here");
    await type("Confirm new password", "grey-lorry-parks-hex");
    expect(within(security()).getByText("The two passwords don't match.")).toBeInTheDocument();
    expect(update).toBeDisabled();
    const again = within(security()).getByLabelText("Confirm new password");
    await userEvent.clear(again);
    await userEvent.type(again, "grey-lorry-parks-here");
    expect(update).toBeEnabled();
  });

  it("should change the password, say the other devices were signed out and clear the fields", async () => {
    const sent = serveProfile();
    await open();
    await type("Current password", "old-password-1");
    await type("New password", "grey-lorry-parks-here");
    await type("Confirm new password", "grey-lorry-parks-here");
    await userEvent.click(within(security()).getByRole("button", { name: "Update password" }));
    expect(await screen.findByText("Password updated. Other devices were signed out.")).toBeInTheDocument();
    expect(sent.password).toEqual([{ current: "old-password-1", next: "grey-lorry-parks-here" }]);
    expect(within(security()).getByLabelText("Current password")).toHaveValue("");
    expect(within(security()).getByLabelText("New password")).toHaveValue("");
  });

  it("should put a wrong current password under that field and keep what was typed", async () => {
    serveProfile();
    server.use(http.post("/api/me/password", () => failure("That isn't your current password.")));
    await open();
    await type("Current password", "nope-nope");
    await type("New password", "grey-lorry-parks-here");
    await type("Confirm new password", "grey-lorry-parks-here");
    await userEvent.click(within(security()).getByRole("button", { name: "Update password" }));
    expect(await within(security()).findByText("That isn't your current password.")).toBeInTheDocument();
    expect(within(security()).getByLabelText("Current password")).toHaveAttribute("aria-invalid", "true");
    expect(within(security()).getByLabelText("New password")).toHaveValue("grey-lorry-parks-here");
  });

  it("should show other password errors, such as too many tries, as an alert", async () => {
    serveProfile();
    server.use(http.post("/api/me/password", () => failure("Too many tries. Please wait 15 minutes and try again.", 429)));
    await open();
    await type("Current password", "old-password-1");
    await type("New password", "grey-lorry-parks-here");
    await type("Confirm new password", "grey-lorry-parks-here");
    await userEvent.click(within(security()).getByRole("button", { name: "Update password" }));
    expect(await within(security()).findByRole("alert")).toHaveTextContent("Too many tries");
  });

  it("should show the two-step switch as off and not available yet, and the last sign-in", async () => {
    serveProfile();
    await open();
    const sw = within(security()).getByRole("switch", { name: "Ask for a code when signing in on a new device" });
    expect(sw).toBeDisabled();
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(within(security()).getByText("Coming soon")).toBeInTheDocument();
    expect(within(security()).getByText(/Last sign-in: .* · Chrome on Windows/)).toBeInTheDocument();
  });
});

describe("profile page: notifications", () => {
  const box = (): HTMLElement => card("Notifications");

  it("should show only the rows for an owner, with an Email column and WhatsApp marked coming soon", async () => {
    serveProfile({ profile: profile({ role: "admin" }) });
    await open("admin");
    const table = within(box()).getByRole("table", { name: "Notification choices" });
    expect(within(table).getAllByRole("rowheader").map((r) => r.textContent?.split(/(?<=[a-z])(?=When|So you|From|For)/)[0])).toHaveLength(4);
    expect(within(table).getByRole("columnheader", { name: /Email/ })).toBeInTheDocument();
    expect(within(table).getByRole("columnheader", { name: /WhatsApp/ })).toHaveTextContent("Coming soon");
    expect(within(table).queryByText("Your request is approved or declined")).not.toBeInTheDocument();
    expect(within(table).queryByText("A new supplier invoice arrives")).not.toBeInTheDocument();
  });

  it("should show a storekeeper the out-of-stock and decided rows, with no Email column", async () => {
    serveProfile({ profile: profile({ role: "store" }) });
    await open("store");
    const table = within(box()).getByRole("table", { name: "Notification choices" });
    expect(within(table).getAllByRole("rowheader")).toHaveLength(2);
    expect(within(table).getByText("A part runs out of stock")).toBeInTheDocument();
    expect(within(table).getByText("Your request is approved or declined")).toBeInTheDocument();
    expect(within(table).queryByRole("columnheader", { name: /Email/ })).not.toBeInTheDocument();
  });

  it("should keep the WhatsApp and email switches off and disabled", async () => {
    serveProfile({ profile: profile({ role: "admin" }) });
    await open("admin");
    for (const sw of within(box()).getAllByRole("switch", { name: /not available yet/ })) {
      expect(sw).toBeDisabled();
      expect(sw).toHaveAttribute("aria-checked", "false");
    }
  });

  it("should save a switch at once, say Saved and keep the change", async () => {
    const sent = serveProfile({ profile: profile({ role: "admin" }) });
    await open("admin");
    const sw = within(box()).getByRole("switch", { name: "A part drops to its reorder level, in the app" });
    expect(sw).toHaveAttribute("aria-checked", "true");
    await userEvent.click(sw);
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(await within(box()).findByText("Saved")).toBeInTheDocument();
    expect(sent.notifications).toEqual([{ inApp: { low_stock: false } }]);
  });

  it("should put the switch back and say why when saving fails", async () => {
    serveProfile({ profile: profile({ role: "admin" }) });
    server.use(http.patch("/api/me/notifications", () => failure("The store is busy. Try again soon.", 500)));
    await open("admin");
    const sw = within(box()).getByRole("switch", { name: "A part drops to its reorder level, in the app" });
    await userEvent.click(sw);
    expect(await screen.findByRole("alert")).toHaveTextContent("The store is busy. Try again soon.");
    await waitFor(() => expect(sw).toHaveAttribute("aria-checked", "true"));
  });

  it("should save the daily summary time", async () => {
    const sent = serveProfile({ notifications: notifications({ dailySummary: "off" }) });
    await open();
    const select = within(box()).getByLabelText("Daily summary at");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["Off", "8:00 am", "6:00 pm"]);
    await userEvent.selectOptions(select, "8:00 am");
    await waitFor(() => expect(sent.notifications).toEqual([{ dailySummary: "08:00" }]));
    expect(await within(box()).findByText("Saved")).toBeInTheDocument();
  });
});

describe("profile page: preferences", () => {
  const box = (): HTMLElement => card("Preferences");

  it("should save each preference as it changes, one field at a time", async () => {
    const sent = serveProfile();
    await open();
    await userEvent.selectOptions(within(box()).getByLabelText("Number format"), "International (124,800)");
    await userEvent.click(within(box()).getByRole("radio", { name: "Receive" }));
    await userEvent.click(within(box()).getByRole("switch", { name: "Sound on scan" }));
    await userEvent.selectOptions(within(box()).getByLabelText("Sidebar"), "Always collapsed");
    await userEvent.click(within(box()).getByRole("radio", { name: "Compact" }));
    await waitFor(() => expect(sent.profile).toHaveLength(5));
    expect(sent.profile).toEqual([
      { preferences: { numberFormat: "international" } },
      { preferences: { scanMode: "receive" } },
      { preferences: { sound: false } },
      { preferences: { sidebar: "collapsed" } },
      { preferences: { density: "compact" } },
    ]);
    expect((await within(box()).findAllByText("Saved")).length).toBeGreaterThan(0);
  });

  it("should offer Hindi as coming soon, not choosable", async () => {
    serveProfile();
    await open();
    const hindi = within(within(box()).getByLabelText("Language")).getByRole("option", { name: "Hindi (coming soon)" });
    expect(hindi).toBeDisabled();
  });

  it("should show the saved choices", async () => {
    serveProfile({ profile: profile({ preferences: { numberFormat: "international", scanMode: "receive", sound: false, sidebar: "expanded", density: "compact" } }) });
    await open();
    expect(within(box()).getByLabelText("Number format")).toHaveValue("international");
    expect(within(box()).getByRole("radio", { name: "Receive" })).toBeChecked();
    expect(within(box()).getByRole("switch", { name: "Sound on scan" })).toHaveAttribute("aria-checked", "false");
    expect(within(box()).getByLabelText("Sidebar")).toHaveValue("expanded");
    expect(within(box()).getByRole("radio", { name: "Compact" })).toBeChecked();
  });
});

describe("profile page: sessions", () => {
  const box = (): HTMLElement => card("Sessions");
  const phone = session({ id: "fam-2", device: "Safari on iOS", kind: "mobile", ip: null, current: false, lastActiveAt: new Date(Date.now() - 2 * 86_400_000).toISOString() });

  it("should list the devices with this one marked, active now, and a last active time for the others", async () => {
    serveProfile({ sessions: [session(), phone] });
    await open();
    const list = within(box()).getByRole("list", { name: "Signed-in devices" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(within(rows[0] as HTMLElement).getByText("This device")).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText("Active now")).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).queryByRole("button")).not.toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByText(/Last active/)).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByRole("button", { name: "Sign out Safari on iOS" })).toBeInTheDocument();
  });

  it("should sign out one other device and drop it from the list", async () => {
    const sent = serveProfile({ sessions: [session(), phone] });
    await open();
    await userEvent.click(within(box()).getByRole("button", { name: "Sign out Safari on iOS" }));
    expect(await screen.findByText("Signed out Safari on iOS")).toBeInTheDocument();
    expect(sent.signedOut).toEqual(["fam-2"]);
    await waitFor(() => expect(within(box()).queryByText("Safari on iOS")).not.toBeInTheDocument());
  });

  it("should sign out of all other devices, and have that button off when there are none", async () => {
    const sent = serveProfile({ sessions: [session(), phone] });
    await open();
    await userEvent.click(within(box()).getByRole("button", { name: "Sign out of all other devices" }));
    expect(await screen.findByText("Signed out of all other devices")).toBeInTheDocument();
    expect(sent.signedOutOthers).toBe(1);
    await waitFor(() => expect(within(box()).getByRole("button", { name: "Sign out of all other devices" })).toBeDisabled());
  });

  it("should show the server's message when signing a device out fails", async () => {
    serveProfile({ sessions: [session(), phone] });
    server.use(http.delete("/api/me/sessions/:id", () => failure("That device is not signed in any more.", 404)));
    await open();
    await userEvent.click(within(box()).getByRole("button", { name: "Sign out Safari on iOS" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("not signed in any more");
  });
});

describe("profile page: reach", () => {
  it("should be in the account menu as Profile & settings, first", async () => {
    wide();
    serveProfile();
    await open();
    fireEvent.click(screen.getByRole("button", { name: /Account menu/ }));
    const items = within(await screen.findByRole("menu", { name: "Account" })).getAllByRole("menuitem");
    expect(items[0]).toHaveTextContent("Profile & settings");
    expect(items[0]).toHaveAttribute("href", "/settings/profile");
  });
});
