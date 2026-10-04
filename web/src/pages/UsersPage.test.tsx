import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { signIn } from "../test/parts";
import { serveUsers, userRow } from "../test/users";
import { renderApp } from "../test/utils";

// signIn() makes the signed-in user id "u1".
const me = userRow("u1", { name: "Asha Rao", role: "admin", email: "asha@x.in" });
const rahul = userRow("u2", { name: "Rahul Verma", email: "rahul@x.in", lastActiveAt: new Date().toISOString() });
const meena = userRow("u5", { name: "Meena Iyer", role: "manager", email: "meena@x.in" });
const priya = userRow("u3", { name: "Priya Shah", email: "priya@x.in", status: "invited" });
const owner = userRow("u4", { name: "Vikram Owner", role: "admin", email: "vikram@x.in" });

function open(route = "/users"): void {
  signIn("admin");
  renderApp(route);
}

const row = (name: string): HTMLElement => screen.getByRole("rowheader", { name: new RegExp(name) }).closest("tr")!;

describe("users page", () => {
  it("should list people with role and status in words, mark your own row and give it no actions", async () => {
    serveUsers([me, rahul, priya, meena]);
    open();
    expect(await screen.findByRole("heading", { level: 1, name: "Users" })).toBeInTheDocument();
    await screen.findByText("Rahul Verma");
    expect(within(row("Asha Rao")).getByText("(you)")).toBeInTheDocument();
    expect(within(row("Asha Rao")).queryByRole("button")).not.toBeInTheDocument();
    expect(within(row("Asha Rao")).getByText("Owner")).toBeInTheDocument();
    expect(within(row("Rahul Verma")).getByText("Storekeeper")).toBeInTheDocument();
    expect(within(row("Meena Iyer")).getByText("Manager")).toBeInTheDocument();
    expect(within(row("Priya Shah")).getByText("Invite sent")).toBeInTheDocument();
    expect(within(row("Rahul Verma")).getByText("Active")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /All/ })).toHaveTextContent("4");
    expect(screen.queryByRole("radio", { name: /Mechanic/ })).not.toBeInTheDocument();
  });

  it("should filter by role through the URL", async () => {
    const seen = serveUsers([me, rahul, meena]);
    open("/users?role=manager");
    await screen.findByText("Meena Iyer");
    expect(screen.getByRole("radio", { name: /Managers/ })).toBeChecked();
    expect(seen.asked).toContain("?role=manager");
    expect(screen.queryByText("Rahul Verma")).not.toBeInTheDocument();
  });

  it("should resend an invite from the row", async () => {
    const seen = serveUsers([me, priya]);
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Resend invite to Priya Shah" }));
    await waitFor(() => expect(seen.resends).toEqual(["u3"]));
    expect(await screen.findByText("Invite sent again.")).toBeInTheDocument();
  });

  it("should give the owner's row no actions, so the one owner is never demoted or disabled", async () => {
    signIn("admin");
    serveUsers([owner, rahul]);
    renderApp("/users");
    await screen.findByText("Vikram Owner");
    expect(within(row("Vikram Owner")).queryByRole("button")).not.toBeInTheDocument();
    expect(within(row("Rahul Verma")).getByRole("button", { name: "More actions for Rahul Verma" })).toBeInTheDocument();
  });

  it("should confirm before disabling, then send disabled and say so", async () => {
    const seen = serveUsers([me, rahul]);
    open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "More actions for Rahul Verma" }));
    await user.click(screen.getByRole("menuitem", { name: "Disable" }));
    const dialog = screen.getByRole("dialog", { name: "Disable Rahul Verma?" });
    expect(within(dialog).getByText("They'll be signed out and can't sign in until you enable them.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Disable" }));
    await waitFor(() => expect(seen.patches).toEqual([{ id: "u2", disabled: true }]));
    expect(await screen.findByText("Rahul Verma is disabled and signed out.")).toBeInTheDocument();
  });
});

describe("add user", () => {
  it("should invite with name, email and role", async () => {
    const seen = serveUsers([me]);
    open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Add user" }));
    const dialog = screen.getByRole("dialog", { name: "Add user" });
    expect(within(dialog).getByText("They get an email with a link to set their password.")).toBeInTheDocument();
    expect(within(dialog).getByText("Role")).toBeVisible();
    await user.type(within(dialog).getByLabelText(/Full name/), "Priya Shah");
    await user.type(within(dialog).getByLabelText(/Email/), "priya@x.in");
    expect(within(dialog).getByRole("radio", { name: "Storekeeper" })).toBeChecked();
    expect(within(dialog).queryByRole("radio", { name: /Owner|Admin|Mechanic/ })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole("radio", { name: "Manager" }));
    await user.click(within(dialog).getByRole("button", { name: "Send invite" }));
    await waitFor(() => expect(seen.invites).toEqual([{ name: "Priya Shah", email: "priya@x.in", role: "manager" }]));
    expect(await screen.findByText("Invite sent to priya@x.in.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Add user" })).not.toBeInTheDocument();
  });

  it("should show field errors on submit and the server's words under Email for a duplicate", async () => {
    const seen = serveUsers([me]);
    open();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Add user" }));
    const dialog = screen.getByRole("dialog", { name: "Add user" });
    await user.click(within(dialog).getByRole("button", { name: "Send invite" }));
    expect(within(dialog).getByText("Enter their full name.")).toBeInTheDocument();
    expect(seen.invites).toEqual([]);

    await user.type(within(dialog).getByLabelText(/Full name/), "Rahul V");
    await user.type(within(dialog).getByLabelText(/Email/), "taken@x.in");
    await user.click(within(dialog).getByRole("button", { name: "Send invite" }));
    const email = within(dialog).getByLabelText(/Email/);
    await waitFor(() => expect(email).toHaveAccessibleDescription("Someone already uses this email."));
    expect(email).toHaveAttribute("aria-invalid", "true");
  });
});
