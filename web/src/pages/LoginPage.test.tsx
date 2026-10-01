import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/server";
import { renderApp, session } from "../test/utils";
import { getAccessToken, type Role } from "../lib/auth";

async function fillAndSubmit(): Promise<void> {
  await userEvent.type(await screen.findByLabelText("Email"), "Asha@Shop.com");
  await userEvent.type(screen.getByLabelText("Password"), "secret");
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

describe("sign-in", () => {
  it("should show the message with tries left and keep the email when the password is wrong", async () => {
    server.use(
      http.post("/api/auth/login", () =>
        HttpResponse.json({ error: "Invalid credentials", triesLeft: 2 }, { status: 401 }),
      ),
    );
    renderApp("/login");
    await fillAndSubmit();
    expect(await screen.findByText("That email and password don't match. 2 tries left.")).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveValue("Asha@Shop.com");
    const pw = screen.getByLabelText("Password") as HTMLInputElement;
    expect(pw).toHaveFocus();
    expect(pw.selectionEnd).toBe(6);
  });

  it("should disable the button and show the countdown when the server answers 429", async () => {
    server.use(
      http.post("/api/auth/login", () =>
        HttpResponse.json({ error: "Too many tries", retryAfter: 90 }, { status: 429 }),
      ),
    );
    renderApp("/login");
    await fillAndSubmit();
    const button = await screen.findByRole("button", { name: "Try again in 1:30" });
    expect(button).toBeDisabled();
    expect(screen.getByText("Too many tries. Wait a moment, then try again.")).toBeInTheDocument();
  });

  it.each<[Role, string]>([
    ["admin", "Requests"],
    ["manager", "Requests"],
    ["store", "Scan"],
  ])("should keep the token in memory and redirect when a %s signs in", async (role, page) => {
    let body: unknown;
    server.use(
      http.post("/api/auth/login", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(session(role));
      }),
    );
    renderApp("/login");
    await fillAndSubmit();
    expect(await screen.findByRole("heading", { name: "Signed in" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: page })).toBeInTheDocument();
    expect(body).toEqual({ email: "asha@shop.com", password: "secret" });
    expect(getAccessToken()).toBe("tok-1");
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it("should show Coming soon when the WhatsApp code tab is chosen", async () => {
    renderApp("/login");
    await userEvent.click(await screen.findByRole("tab", { name: "WhatsApp code" }));
    expect(screen.getByRole("tab", { name: "WhatsApp code" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("status", { name: "" })).toHaveTextContent(/Coming soon/);
  });

  it("should skip the form when the silent refresh finds a session", async () => {
    server.use(http.post("/api/auth/refresh", () => HttpResponse.json(session("store"))));
    renderApp("/login");
    expect(await screen.findByRole("heading", { name: "Scan" })).toBeInTheDocument();
  });
});

describe("email check", () => {
  it("should ask for a valid email and send nothing when the address is malformed", async () => {
    let called = false;
    server.use(http.post("/api/auth/login", () => ((called = true), HttpResponse.json(session("admin")))));
    renderApp("/login");
    await userEvent.type(await screen.findByLabelText("Email"), "asha@");
    await userEvent.type(screen.getByLabelText("Password"), "secret");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText(/Enter a valid email address/)).toBeInTheDocument();
    expect(called).toBe(false);
  });
});
