import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../../test/server";
import { part, servePart, signIn } from "../../test/parts";
import { renderApp } from "../../test/utils";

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
