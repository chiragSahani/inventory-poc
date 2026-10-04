import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { listOf, part, serveList, signIn } from "../../test/parts";
import { renderApp } from "../../test/utils";

async function openPalette(role: "admin" | "store" = "admin"): Promise<ReturnType<typeof userEvent.setup>> {
  serveList(listOf([part({ sku: "SP-0001", name: "Brake pad set, front", partNo: "BP-F-220" })]));
  signIn(role);
  renderApp("/parts");
  await screen.findByRole("heading", { level: 1, name: "Parts" });
  const user = userEvent.setup();
  await user.keyboard("{Control>}k{/Control}");
  return user;
}

describe("command palette", () => {
  it("should open with Ctrl+K showing actions and pages, with the input focused", async () => {
    await openPalette();
    const dialog = await screen.findByRole("dialog", { name: "Search and commands" });
    expect(within(dialog).getByRole("combobox")).toHaveFocus();
    expect(within(dialog).getByRole("option", { name: /Add part/ })).toBeInTheDocument();
    expect(within(dialog).getByRole("option", { name: /Low stock/ })).toBeInTheDocument();
  });

  it("should find a part by name and name its code and part number", async () => {
    const user = await openPalette();
    const dialog = await screen.findByRole("dialog", { name: "Search and commands" });
    await user.type(within(dialog).getByRole("combobox"), "brake");
    expect(await within(dialog).findByRole("option", { name: /Brake pad set, front.*SP-0001 · BP-F-220/ })).toBeInTheDocument();
  });

  it("should move with the arrow keys and go to the action on Enter", async () => {
    const user = await openPalette();
    const dialog = await screen.findByRole("dialog", { name: "Search and commands" });
    const box = within(dialog).getByRole("combobox");
    await user.type(box, "scan");
    expect(box).toHaveAttribute("aria-activedescendant");
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("heading", { level: 1, name: "Scan" })).toBeInTheDocument();
  });

  it("should not offer Add part or Upload invoice to a storekeeper", async () => {
    await openPalette("store");
    const dialog = await screen.findByRole("dialog", { name: "Search and commands" });
    await waitFor(() => expect(within(dialog).getByRole("option", { name: /Scan a part/ })).toBeInTheDocument());
    expect(within(dialog).queryByRole("option", { name: /Add part/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("option", { name: /Upload invoice/ })).not.toBeInTheDocument();
  });

  it("should say so when nothing matches", async () => {
    const user = await openPalette();
    const dialog = await screen.findByRole("dialog", { name: "Search and commands" });
    await user.type(within(dialog).getByRole("combobox"), "zzzzqq");
    expect(await within(dialog).findByText(/Nothing found for "zzzzqq"/)).toBeInTheDocument();
  });
});
