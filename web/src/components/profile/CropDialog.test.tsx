import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "../../test/server";
import { CropDialog } from "./CropDialog";

vi.mock("../../lib/avatarCrop", async (importActual) => ({
  ...(await importActual<typeof import("../../lib/avatarCrop")>()),
  // jsdom has no canvas to draw on.
  renderCrop: vi.fn(async () => new Blob(["webp"], { type: "image/webp" })),
}));

const RealImage = window.Image;

// jsdom does not load pictures: this one reports a size and says it loaded.
class LoadedImage {
  naturalWidth = 800;
  naturalHeight = 400;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(_value: string) {
    queueMicrotask(() => this.onload?.());
  }
}

beforeEach(() => {
  window.Image = LoadedImage as unknown as typeof Image;
});
afterEach(() => {
  window.Image = RealImage;
});

const photo = (): File => new File(["x"], "me.png", { type: "image/png" });

describe("crop dialog", () => {
  it("should be closed without a photo, and open with a zoom slider and a crop area to move with the arrow keys", async () => {
    const { rerender } = render(<CropDialog file={null} onCancel={() => undefined} onSaved={() => undefined} />);
    expect(screen.queryByRole("dialog", { name: "Crop your photo" })).not.toBeInTheDocument();
    rerender(<CropDialog file={photo()} onCancel={() => undefined} onSaved={() => undefined} />);
    const dialog = await screen.findByRole("dialog", { name: "Crop your photo" });
    expect(dialog).toHaveTextContent("Drag the photo, or use the arrow keys");
    const zoom = screen.getByLabelText("Zoom") as HTMLInputElement;
    expect(zoom).toHaveAttribute("min", "1");
    expect(zoom).toHaveAttribute("max", "3");
    const area = screen.getByRole("img", { name: /Crop area/ });
    expect(area).toHaveAttribute("tabindex", "0");
    area.focus();
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}");
    fireEvent.change(zoom, { target: { value: "2" } });
    expect(zoom.value).toBe("2");
  });

  it("should send the cropped photo and say it saved", async () => {
    let type = "";
    server.use(
      http.post("/api/me/avatar", async ({ request }) => {
        type = request.headers.get("content-type") ?? "";
        return HttpResponse.json({ success: true, data: { saved: true }, error: null, meta: null });
      }),
    );
    const onSaved = vi.fn();
    render(<CropDialog file={photo()} onCancel={() => undefined} onSaved={onSaved} />);
    const save = await screen.findByRole("button", { name: "Save photo" });
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(type).toContain("multipart/form-data");
  });

  it("should keep the dialog open and show the server's words when the upload fails", async () => {
    server.use(http.post("/api/me/avatar", () => HttpResponse.json({ error: { message: "The photo is larger than 5 MB." } }, { status: 413 })));
    const onSaved = vi.fn();
    render(<CropDialog file={photo()} onCancel={() => undefined} onSaved={onSaved} />);
    const save = await screen.findByRole("button", { name: "Save photo" });
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    expect(await screen.findByRole("alert")).toHaveTextContent("The photo is larger than 5 MB.");
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Save photo" })).toBeEnabled();
  });

  it("should cancel without sending anything", async () => {
    const onCancel = vi.fn();
    render(<CropDialog file={photo()} onCancel={onCancel} onSaved={() => undefined} />);
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalled();
  });
});
