import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "../test/server";
import { failure } from "../test/dashboard";
import { listOf, part, serveList, servePart, signIn } from "../test/parts";
import { ok, serve as serveScan } from "../test/scan";
import { renderApp } from "../test/utils";

vi.mock("../lib/partImages", async (original) => ({
  ...(await original<typeof import("../lib/partImages")>()),
  compressImage: (f: File) => Promise.resolve(f),
}));

const posted: unknown[] = [];
const patched: unknown[] = [];

function serve(): void {
  posted.length = 0;
  patched.length = 0;
  serveList(listOf([], 0, 1, ["Bearings", "Filters"]));
  server.use(
    http.get("/api/dashboard/summary", () => ok({ pendingRequests: 0, oldestPendingAt: null, lowStock: 0, outOfStock: 0, parts: 0, categories: 0, labelsToPrint: 0, newPartsForLabels: 0 })),
    http.get("/api/parts/next-code", () => ok({ code: "SP-0143" })),
    http.get("/api/parts/by-code/:code", () => failure("No part has this code.", 404)),
    http.get("/api/suppliers", () => ok({ items: [{ id: "s1", name: "Bosch India", leadDays: 5, blacklisted: false }], total: 1 })),
    http.get("/api/insights/parts/:sku", () => failure("none", 404)),
    http.get("/api/parts/:sku/moves", () => ok([], { page: 1, limit: 25, total: 0 })),
    http.post("/api/parts", async ({ request }) => {
      posted.push(await request.json());
      return ok(part({ sku: "SP-0143", name: "Brake pad" }));
    }),
    http.patch("/api/parts/:sku", async ({ request }) => {
      patched.push(await request.json());
      return ok(part());
    }),
    http.post("/api/parts/images", () => ok({ id: "a".repeat(24) })),
    http.get("/api/parts/images/:id", () => new HttpResponse(new Uint8Array([1]), { headers: { "Content-Type": "image/jpeg" } })),
  );
}

beforeEach(() => {
  localStorage.clear();
  serve();
});

async function open(route = "/parts/new", role: "admin" | "manager" | "store" = "manager"): Promise<void> {
  signIn(role);
  renderApp(route);
}

describe("Add new part", () => {
  it("should show the two columns of cards, with the code made for you and a barcode for it", async () => {
    await open();
    expect(await screen.findByRole("heading", { level: 1, name: "Add new part" })).toBeInTheDocument();
    for (const name of ["Basics", "Classification", "Stock", "Images", "Supplier", "Barcode"]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    }
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Part code" })).toHaveValue("SP-0143"));
    expect(screen.getByRole("img", { name: "Barcode for SP-0143" })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Print label after saving" })).toBeChecked();
  });

  it("should say what is missing, move to the first problem and send nothing", async () => {
    await open();
    await userEvent.click(await screen.findByRole("button", { name: "Add part" }));
    expect(await screen.findByText("Enter the part name.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("textbox", { name: /Part name/ })).toHaveFocus());
    expect(posted).toHaveLength(0);
  });

  it("should check a field when the person leaves it", async () => {
    await open();
    await userEvent.type(await screen.findByRole("textbox", { name: "HSN code" }), "12");
    await userEvent.tab();
    expect(await screen.findByText("HSN code is 4 to 8 digits.")).toBeInTheDocument();
  });

  it("should save the part with the numbers parsed and open it with the print offer", async () => {
    await open();
    server.use(
      http.get("/api/parts/SP-0143", () => HttpResponse.json(part({ sku: "SP-0143", name: "Brake pad" }))),
      http.get("/api/parts/SP-0143/qr.svg", () => new HttpResponse("<svg xmlns='http://www.w3.org/2000/svg'/>", { headers: { "Content-Type": "image/svg+xml" } })),
    );
    await userEvent.type(await screen.findByRole("textbox", { name: /Part name/ }), "Brake pad");
    await userEvent.type(screen.getByRole("textbox", { name: "Reorder level" }), "6");
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "GST rate" }), "18");
    await userEvent.type(screen.getByRole("textbox", { name: "Compatible vehicles and machines" }), "JCB 3DX{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Add part" }));

    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ name: "Brake pad", minStock: 6, gstRate: 18, compatible: ["JCB 3DX"], openingStock: 0, unit: "pcs" });
    expect(posted[0]).not.toHaveProperty("sku");
    expect(await screen.findByText("Part added. Print its label now?")).toBeInTheDocument();
    expect(localStorage.getItem("part-draft")).toBeNull();
  });

  it("should add pictures, show them, and keep their ids in the saved part", async () => {
    await open();
    const file = new File([new Uint8Array([1, 2, 3])], "pad.png", { type: "image/png" });
    await userEvent.upload(await screen.findByLabelText("Choose pictures"), file);
    expect(await screen.findByRole("img", { name: "Picture 1" })).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: /Part name/ }), "Brake pad");
    await userEvent.click(screen.getByRole("button", { name: "Add part" }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ imageIds: ["a".repeat(24)] });
  });

  it("should remove a picture and refuse a file that is not a picture", async () => {
    await open();
    const input = await screen.findByLabelText("Choose pictures");
    await userEvent.upload(input, new File([new Uint8Array([1])], "pad.png", { type: "image/png" }));
    await screen.findByRole("img", { name: "Picture 1" });
    await userEvent.click(screen.getByRole("button", { name: "Remove picture 1" }));
    expect(screen.queryByRole("img", { name: "Picture 1" })).not.toBeInTheDocument();
    await userEvent.upload(input, new File(["x"], "notes.pdf", { type: "application/pdf" }), { applyAccept: false });
    expect(await screen.findByText("notes.pdf isn't a JPG, PNG or WebP picture.")).toBeInTheDocument();
  });

  it("should keep a draft as it is typed and bring it back, and let the person start fresh", async () => {
    await open();
    await userEvent.type(await screen.findByRole("textbox", { name: /Part name/ }), "Fuel filter");
    await userEvent.click(screen.getByRole("button", { name: "Save as draft" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Parts" })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("part-draft") ?? "{}")).toMatchObject({ name: "Fuel filter" });

    await userEvent.click(screen.getByRole("button", { name: "Add part" }));
    expect(await screen.findByText("We brought back your unfinished part.")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Part name/ })).toHaveValue("Fuel filter");
    await userEvent.click(screen.getByRole("button", { name: "Start fresh" }));
    expect(screen.getByRole("textbox", { name: /Part name/ })).toHaveValue("");
    expect(localStorage.getItem("part-draft")).toBeNull();
  });

  it("should warn before leaving with changes, and let the person stay", async () => {
    await open();
    await userEvent.type(await screen.findByRole("textbox", { name: /Part name/ }), "Fuel filter");
    await userEvent.click(screen.getByRole("link", { name: "Back to parts" }));
    const dialog = await screen.findByRole("dialog", { name: "Leave without saving?" });
    expect(dialog).toHaveTextContent("kept as a draft");
    await userEvent.click(screen.getByRole("button", { name: "Stay here" }));
    expect(screen.getByRole("heading", { level: 1, name: "Add new part" })).toBeInTheDocument();
  });

  it("should open with a scanned code and not bring back an old draft", async () => {
    localStorage.setItem("part-draft", JSON.stringify({ name: "Old draft" }));
    await open("/parts/new?code=ACC-XX-0001");
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Part code" })).toHaveValue("ACC-XX-0001"));
    expect(screen.getByRole("textbox", { name: /Part name/ })).toHaveValue("");
  });

  it("should say so when the code is used by another part", async () => {
    server.use(http.get("/api/parts/by-code/:code", () => ok({ sku: "ACC-1" })));
    await open();
    const code = await screen.findByRole("textbox", { name: "Part code" });
    await waitFor(() => expect(code).toHaveValue("SP-0143"));
    await userEvent.clear(code);
    await userEvent.type(code, "ACC-1");
    expect(await screen.findByText("Code ACC-1 is used by another part.")).toBeInTheDocument();
  });

  it("should not be open to a storekeeper", async () => {
    serveScan();
    await open("/parts/new", "store");
    expect(await screen.findByLabelText("Part code")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Add new part" })).not.toBeInTheDocument();
  });
});

describe("Edit part", () => {
  it("should fill the form from the part, keep the code fixed and send only what changed", async () => {
    servePart(part({ sku: "SP-0001", name: "Ball bearing 6205", brand: "SKF", minStock: 5 }));
    await open("/parts/SP-0001/edit");
    expect(await screen.findByRole("heading", { level: 1, name: "Edit part" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /Part name/ })).toHaveValue("Ball bearing 6205");
    expect(screen.getByRole("textbox", { name: "Part code" })).toHaveAttribute("readonly");
    expect(screen.queryByRole("textbox", { name: "Opening quantity" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save as draft" })).not.toBeInTheDocument();

    const brand = screen.getByRole("textbox", { name: "Brand or manufacturer" });
    await userEvent.clear(brand);
    await userEvent.type(screen.getByRole("textbox", { name: "Bin" }), "B3");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(patched).toHaveLength(1));
    expect(patched[0]).toEqual({ brand: null, bin: "B3" });
  });

  it("should say when the part can't be found", async () => {
    server.use(http.get("/api/parts/:sku", () => failure("Part not found.", 404)));
    await open("/parts/NOPE/edit");
    expect(await screen.findByText("Part not found.")).toBeInTheDocument();
  });
});

describe("money on the part form", () => {
  it("should show the last cost field when the owner adds a part", async () => {
    await open("/parts/new", "admin");
    expect(await screen.findByRole("textbox", { name: "Last cost (₹)" })).toBeInTheDocument();
  });

  it("should hide the last cost field and send no price when a manager adds a part", async () => {
    await open("/parts/new", "manager");
    await screen.findByRole("heading", { level: 1, name: "Add new part" });
    expect(screen.queryByRole("textbox", { name: "Last cost (₹)" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Lead time (days)" })).toBeInTheDocument();
  });
});
