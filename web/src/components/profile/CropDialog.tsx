import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactElement } from "react";
import { HttpError } from "../../lib/http";
import { MAX_ZOOM, MIN_ZOOM, START, VIEW, clampCrop, placement, renderCrop, uploadAvatar, type Crop } from "../../lib/avatarCrop";
import { Alert } from "../ui/Alert";
import { Button } from "../ui/Button";
import { Dialog } from "../ui/Dialog";

interface CropDialogProps {
  /** The photo the person picked, or null while the dialog is closed. */
  file: File | null;
  onCancel: () => void;
  onSaved: () => void;
}

const STEP = 8;

export function CropDialog({ file, onCancel, onSaved }: CropDialogProps): ReactElement {
  return (
    <Dialog open={file !== null} onClose={onCancel} title="Crop your photo">
      {file ? <Cropper key={`${file.name}-${file.size}-${file.lastModified}`} file={file} onCancel={onCancel} onSaved={onSaved} /> : null}
    </Dialog>
  );
}

function Cropper({ file, onCancel, onSaved }: { file: File; onCancel: () => void; onSaved: () => void }): ReactElement {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState<Crop>(START);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => setImage(img);
    img.onerror = () => setProblem("We couldn't read that photo. Try another one.");
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx || !image) return;
    ctx.clearRect(0, 0, VIEW, VIEW);
    const { dx, dy, dw, dh } = placement(image.naturalWidth, image.naturalHeight, crop);
    ctx.drawImage(image, dx, dy, dw, dh);
  }, [image, crop]);

  const move = (dx: number, dy: number): void => {
    if (image) setCrop((c) => clampCrop(image.naturalWidth, image.naturalHeight, { ...c, x: c.x + dx, y: c.y + dy }));
  };
  const zoom = (value: number): void => {
    if (image) setCrop((c) => clampCrop(image.naturalWidth, image.naturalHeight, { ...c, zoom: value }));
  };
  const onKey = (e: KeyboardEvent): void => {
    const keys: Record<string, [number, number]> = { ArrowLeft: [STEP, 0], ArrowRight: [-STEP, 0], ArrowUp: [0, STEP], ArrowDown: [0, -STEP] };
    const delta = keys[e.key];
    if (!delta) return;
    e.preventDefault();
    move(delta[0], delta[1]);
  };
  const down = (e: PointerEvent): void => {
    drag.current = { x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const dragged = (e: PointerEvent): void => {
    if (!drag.current) return;
    move(e.clientX - drag.current.x, e.clientY - drag.current.y);
    drag.current = { x: e.clientX, y: e.clientY };
  };

  const save = async (): Promise<void> => {
    if (!image) return;
    setSaving(true);
    setProblem(null);
    try {
      await uploadAvatar(await renderCrop(image, crop));
      onSaved();
    } catch (err) {
      setProblem(err instanceof HttpError ? err.message : "Couldn't save the photo. Please try again.");
      setSaving(false);
    }
  };

  return (
    <>
      <p className="m-0 mt-2 t-body text-(--text-secondary)">Drag the photo, or use the arrow keys, to choose the part that shows.</p>
      {problem ? <Alert bare message={problem} /> : null}
      <div className="mt-4 grid justify-center">
        <canvas
          ref={canvas}
          width={VIEW}
          height={VIEW}
          tabIndex={0}
          role="img"
          aria-label="Crop area. Use the arrow keys to move the photo."
          onKeyDown={onKey}
          onPointerDown={down}
          onPointerMove={dragged}
          onPointerUp={() => (drag.current = null)}
          className="size-64 cursor-grab touch-none rounded-full bg-(--bg-sunken) active:cursor-grabbing"
        />
      </div>
      <label className="mt-4 block t-small-medium text-(--text-secondary)">
        Zoom
        <input
          type="range"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={0.01}
          value={crop.zoom}
          onChange={(e) => zoom(Number(e.target.value))}
          className="mt-1 block w-full accent-(--action-primary)"
        />
      </label>
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button loading={saving} disabled={!image} onClick={() => void save()}>
          Save photo
        </Button>
      </div>
    </>
  );
}
