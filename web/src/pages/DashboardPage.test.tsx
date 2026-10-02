import { screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/server";
import { signIn } from "../test/parts";
import { renderApp } from "../test/utils";

describe("dashboard", () => {
  it("should show the totals from the backend's enveloped list when signed in", async () => {
    server.use(
      http.get("/api/parts", ({ request }) => {
        const unprinted = new URL(request.url).searchParams.get("printed") === "false";
        return HttpResponse.json({
          success: true,
          data: [],
          error: null,
          meta: { page: 1, limit: 1, total: unprinted ? 12 : 158 },
        });
      }),
    );
    signIn("admin");
    renderApp("/dashboard");
    expect(await screen.findByText("158")).toBeInTheDocument();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Who can sign in/ })).toBeInTheDocument();
  });
});
