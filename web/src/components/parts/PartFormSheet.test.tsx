import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../../test/server";
import { listOf, part, serveList, servePart, signIn } from "../../test/parts";
import { renderApp } from "../../test/utils";

async function openAdd(): Promise<HTMLElement> {
  serveList(listOf([]));
  signIn("manager");
  renderApp("/parts");
  await userEvent.click((await screen.findAllByRole("button", { name: "Add part" }))[0]!);
  return screen.findByRole("dialog", { name: "Add part" });
}

describe("add part", () => {
  it("should show errors under the fields and send nothing when the form is empty", async () => {
    let posted = false;
    server.use(http.post("/api/parts", () => ((posted = true), HttpResponse.json(part(), { status: 201 }))));
    const dialog = await openAdd();
    await userEvent.click(within(dialog).getByRole("button", { name: "Add part" }));
    expect(await within(dialog).findByText("Enter the part name.")).toBeInTheDocument();
    expect(within(dialog).getByText(/Enter the opening stock/)).toBeInTheDocument();
    expect(posted).toBe(false);
    expect(within(dialog).getByLabelText("Part name *")).toHaveAttribute("aria-invalid", "true");
  });

  it("should send openingStock as a number, then open the new part with a print prompt", async () => {
    let body: unknown;
    server.use(
      http.post("/api/parts", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(part({ sku: "SP-0009", name: "Felt pad" }), { status: 201 });
      }),
    );
    servePart(part({ sku: "SP-0009", name: "Felt pad" }));
    const dialog = await openAdd();
    await userEvent.type(within(dialog).getByLabelText("Part name *"), "Felt pad");
    await userEvent.type(within(dialog).getByLabelText("Opening stock *"), "12");
    await userEvent.type(within(dialog).getByLabelText("Rack"), "R2");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add part" }));
    expect(await screen.findByRole("heading", { name: "Felt pad" })).toBeInTheDocument();
    expect(body).toEqual({ name: "Felt pad", openingStock: 12, rack: "R2", tracking: "bulk" });
    expect(screen.getByText("Part added. Print its label now?")).toBeInTheDocument();
    expect(screen.getByText("Part added")).toBeInTheDocument();
  });

  it("should show the server's message when the part already exists", async () => {
    server.use(
      http.post("/api/parts", () =>
        HttpResponse.json({ error: "A part with this name and number already exists." }, { status: 409 }),
      ),
    );
    const dialog = await openAdd();
    await userEvent.type(within(dialog).getByLabelText("Part name *"), "Felt pad");
    await userEvent.type(within(dialog).getByLabelText("Opening stock *"), "0");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add part" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "A part with this name and number already exists.",
    );
    expect(within(dialog).getByLabelText("Part name *")).toHaveValue("Felt pad");
  });
});

describe("edit part", () => {
  async function openEdit(): Promise<HTMLElement> {
    servePart(part({ category: "Bearings", rack: "R2-B4", criticality: "Vital" }));
    signIn("manager");
    renderApp("/parts/SP-0001");
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    return screen.findByRole("dialog", { name: "Edit part" });
  }

  it("should send only the fields that changed", async () => {
    let body: unknown;
    server.use(
      http.patch("/api/parts/:sku", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(part({ rack: "R9" }));
      }),
    );
    const dialog = await openEdit();
    expect(within(dialog).getByLabelText("Part name *")).toHaveValue("Ball bearing 6205");
    expect(within(dialog).queryByLabelText("Opening stock *")).not.toBeInTheDocument();
    const rack = within(dialog).getByLabelText("Rack");
    await userEvent.clear(rack);
    await userEvent.type(rack, "R9");
    await userEvent.click(within(dialog).getByRole("radio", { name: "Desirable" }));
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Changes saved")).toBeInTheDocument();
    expect(body).toEqual({ rack: "R9", criticality: "Desirable" });
  });

  it("should send nothing and close when nothing changed", async () => {
    let patched = false;
    server.use(http.patch("/api/parts/:sku", () => ((patched = true), HttpResponse.json(part()))));
    const dialog = await openEdit();
    await userEvent.click(within(dialog).getByRole("button", { name: "Save changes" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(patched).toBe(false);
  });
});
