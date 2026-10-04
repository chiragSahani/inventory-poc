import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/server";
import { renderApp, session } from "../test/utils";
import { getAccessToken, type Role } from "../lib/auth";

function signedInAs(role: Role): void {
  server.use(
    http.post("/api/auth/refresh", () =>
      HttpResponse.json({ success: true, data: session(role), error: null, meta: null }),
    ),
  );
}

describe("route guards", () => {
  it("should send a store user from /users to the scanner", async () => {
    signedInAs("store");
    renderApp("/users");
    expect(await screen.findByRole("heading", { name: "Scan" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Users" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Users" })).not.toBeInTheDocument();
  });

  it("should show Users to an admin", async () => {
    signedInAs("admin");
    renderApp("/users");
    expect(await screen.findByRole("heading", { name: "Users" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Users" })).toBeInTheDocument();
  });

  it("should send a signed-out visitor to sign in", async () => {
    renderApp("/requests");
    expect(await screen.findByLabelText("Email")).toBeInTheDocument();
  });

  it("should clear the token and return to sign in when Sign out is pressed", async () => {
    signedInAs("manager");
    renderApp("/requests");
    await screen.findByRole("heading", { name: "Requests" });
    await userEvent.click(screen.getByRole("button", { name: /Account menu/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(await screen.findByLabelText("Email")).toBeInTheDocument();
    expect(getAccessToken()).toBeNull();
  });
});
