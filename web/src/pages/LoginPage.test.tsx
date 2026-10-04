import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse, type JsonBodyType } from "msw";
import { describe, expect, it } from "vitest";
import { server } from "../test/server";
import { renderApp, session } from "../test/utils";
import { getAccessToken, type Role } from "../lib/auth";

const ok = (role: Role): JsonBodyType => ({ success: true, data: session(role), error: null, meta: null });
const fail = (code: string, message: string, details: Record<string, number> = {}): JsonBodyType => ({
  success: false,
  data: null,
  error: { code, message, ...details },
  meta: null,
});

const WRONG = "That email and password do not match. Check them and try again.";
const email = (): HTMLInputElement => screen.getByLabelText("Email") as HTMLInputElement;
const password = (): HTMLInputElement => screen.getByLabelText("Password") as HTMLInputElement;

async function openLogin(): Promise<void> {
  renderApp("/login");
  await screen.findByLabelText("Email");
}
async function fillAndSubmit(): Promise<void> {
  await userEvent.type(email(), "Asha@Shop.com");
  await userEvent.type(password(), "secret");
  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

describe("login form", () => {
  it("should show labelled fields, the help line, and no sign-up or remember-me when it opens", async () => {
    await openLogin();
    expect(screen.getByRole("heading", { name: "Welcome back" })).toBeInTheDocument();
    expect(email()).toHaveAttribute("autocomplete", "username");
    expect(password()).toHaveAttribute("autocomplete", "current-password");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(screen.getByText("Spare Parts Inventory Management")).toBeInTheDocument();
    expect(screen.queryByText(/remember me/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/sign up|create account/i)).not.toBeInTheDocument();
  });

  it("should show the admin notice when Forgot password is pressed", async () => {
    await openLogin();
    await userEvent.click(screen.getByRole("button", { name: "Forgot password?" }));
    expect(screen.getByRole("status")).toHaveTextContent("Ask your admin to reset your password.");
  });

  it("should show the same generic banner, keep the email, clear and focus the password when sign-in fails", async () => {
    server.use(
      http.post("/api/auth/login", () =>
        HttpResponse.json(fail("INVALID_CREDENTIALS", "Invalid credentials", { triesLeft: 2 }), {
          status: 401,
        }),
      ),
    );
    await openLogin();
    await fillAndSubmit();
    expect(await screen.findByRole("alert")).toHaveTextContent(WRONG);
    expect(email()).toHaveValue("Asha@Shop.com");
    expect(password()).toHaveValue("");
    await waitFor(() => expect(password()).toHaveFocus());
  });

  it("should show the lockout banner and disable the button when the server answers 429", async () => {
    server.use(
      http.post("/api/auth/login", () =>
        HttpResponse.json(fail("RATE_LIMITED", "Too many tries", { retryAfter: 90 }), { status: 429 }),
      ),
    );
    await openLogin();
    await fillAndSubmit();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Too many attempts. Try again in a few minutes.",
    );
    expect(screen.getByRole("button", { name: "Sign in" })).toBeDisabled();
  });

  it("should disable the fields and show Signing in... while the request is running", async () => {
    server.use(
      http.post("/api/auth/login", async () => {
        await delay(150);
        return HttpResponse.json(ok("admin"));
      }),
    );
    await openLogin();
    await fillAndSubmit();
    const busy = await screen.findByRole("button", { name: "Signing in..." });
    expect(busy).toBeDisabled();
    expect(email()).toBeDisabled();
    expect(password()).toBeDisabled();
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
  });

  it("should show an inline message under each field and send nothing when they are empty", async () => {
    let called = false;
    server.use(http.post("/api/auth/login", () => ((called = true), HttpResponse.json(ok("admin")))));
    await openLogin();
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Enter your email address.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
    expect(email()).toHaveAttribute("aria-invalid", "true");
    expect(email()).toHaveFocus();
    expect(called).toBe(false);
  });

  it("should ask for a valid email when the address is malformed, then clear the message when typing", async () => {
    await openLogin();
    await userEvent.type(email(), "asha@");
    await userEvent.type(password(), "secret");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText(/Enter a valid email address/)).toBeInTheDocument();
    await userEvent.type(email(), "shop.com");
    expect(screen.queryByText(/Enter a valid email address/)).not.toBeInTheDocument();
  });

  it("should toggle the password between hidden and shown with aria-pressed", async () => {
    await openLogin();
    const toggle = screen.getByRole("button", { name: "Show password" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(password()).toHaveAttribute("type", "password");
    await userEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
    expect(password()).toHaveAttribute("type", "text");
  });

  it("should submit when Enter is pressed in the password field", async () => {
    let body: unknown;
    server.use(
      http.post("/api/auth/login", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(ok("admin"));
      }),
    );
    await openLogin();
    await userEvent.type(email(), "Asha@Shop.com");
    await userEvent.type(password(), "secret{Enter}");
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(body).toEqual({ email: "asha@shop.com", password: "secret" });
  });

  it("should keep the token in memory only and go to the dashboard when sign-in works", async () => {
    server.use(http.post("/api/auth/login", () => HttpResponse.json(ok("admin"))));
    await openLogin();
    await fillAndSubmit();
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(getAccessToken()).toBe("tok-1");
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it("should skip the form when the silent refresh finds a session", async () => {
    server.use(http.post("/api/auth/refresh", () => HttpResponse.json(ok("admin"))));
    renderApp("/login");
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
  });
});
