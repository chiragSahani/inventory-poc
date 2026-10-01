import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/server";
import { listOf, part, serveList, servePart, signIn } from "../test/parts";
import { renderApp } from "../test/utils";

describe("parts list", () => {
  it("should send q once, after the typing pauses, when the search is typed", async () => {
    const seen = serveList(listOf([part()]));
    signIn("manager");
    renderApp("/parts");
    await screen.findByText("Ball bearing 6205");
    await userEvent.type(screen.getByLabelText("Search parts"), "bear");
    await waitFor(() => expect(seen.at(-1)).toContain("q=bear"));
    expect(seen.filter((s) => s.includes("q="))).toHaveLength(1);
  });

  it("should send printed=false when Not printed is chosen, and drop it for All", async () => {
    const seen = serveList(listOf([part()]));
    signIn("manager");
    renderApp("/parts");
    await screen.findByText("Ball bearing 6205");
    expect(seen[0]).not.toContain("printed");
    await userEvent.click(screen.getByRole("button", { name: "Not printed" }));
    await waitFor(() => expect(seen.at(-1)).toContain("printed=false"));
    await userEvent.click(screen.getByRole("button", { name: "All" }));
    await waitFor(() => expect(seen.at(-1)).not.toContain("printed"));
  });

  it("should move pages and keep the page in the URL when Next and Previous are pressed", async () => {
    const all = Array.from({ length: 60 }, (_, i) => part({ sku: `SP-${i + 1}`, name: `Part ${i + 1}` }));
    const seen = serveList((s) => {
      const page = Number(s.get("page"));
      return listOf(all.slice((page - 1) * 25, page * 25), 60, page);
    });
    signIn("manager");
    renderApp("/parts");
    expect(await screen.findByText("Showing 1 to 25 of 60")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Showing 26 to 50 of 60")).toBeInTheDocument();
    expect(seen.at(-1)).toContain("page=2");
    await userEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByText("Showing 1 to 25 of 60")).toBeInTheDocument();
  });

  it("should start on the page named in the URL", async () => {
    const seen = serveList(listOf([part()], 60, 3));
    signIn("manager");
    renderApp("/parts?page=3");
    await screen.findByText("Ball bearing 6205");
    expect(seen[0]).toContain("page=3");
  });

  it("should show 0 in the danger colour when a part is out of stock", async () => {
    serveList(listOf([part({ onHand: 0 })]));
    signIn("manager");
    renderApp("/parts");
    expect(await screen.findByText("0")).toHaveClass("text-danger");
  });

  it("should show an empty state with Add part for a manager", async () => {
    serveList(listOf([]));
    signIn("manager");
    renderApp("/parts");
    expect(await screen.findByText(/No parts yet/)).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add part" }).length).toBeGreaterThan(0);
  });

  it("should show the server message with a retry when the list fails", async () => {
    server.use(
      http.get("/api/parts", () =>
        HttpResponse.json({ error: "The store is busy. Try again soon." }, { status: 500 }),
      ),
    );
    signIn("manager");
    renderApp("/parts");
    expect(await screen.findByRole("alert")).toHaveTextContent("The store is busy. Try again soon.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("roles", () => {
  it("should hide Add, Edit and Upload from a store user", async () => {
    serveList(listOf([part()]));
    servePart(part());
    signIn("store");
    renderApp("/parts");
    await screen.findByText("Ball bearing 6205");
    expect(screen.queryByRole("button", { name: "Add part" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upload Excel" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Print labels" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: /Ball bearing 6205/ }));
    expect(await screen.findByRole("heading", { name: "Ball bearing 6205" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Print label" })).toBeInTheDocument();
  });

  it("should show Add, Edit and Upload to a manager", async () => {
    serveList(listOf([part()]));
    servePart(part());
    signIn("manager");
    renderApp("/parts");
    await screen.findByText("Ball bearing 6205");
    expect(screen.getByRole("button", { name: "Add part" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload Excel" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: /Ball bearing 6205/ }));
    expect(await screen.findByRole("button", { name: "Edit" })).toBeInTheDocument();
  });
});
