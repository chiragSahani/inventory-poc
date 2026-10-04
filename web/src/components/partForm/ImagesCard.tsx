import { useMemo, useRef, useState, type DragEvent, type ReactElement } from "react";
import { useQuery } from "@tanstack/react-query";
import { MAX_BYTES, compressImage, isPicture } from "../../lib/partImages";
import { MAX_IMAGES } from "../../lib/partEditor";
import { fetchPartImage, uploadPartImage } from "../../lib/parts";
import { Alert } from "../ui/Alert";
import { Icon } from "../ui/Icon";
import { Skeleton } from "../ui/Skeleton";
import { FormCard } from "./FormCard";

// The picture is fetched with the sign-in, so it is shown from a local copy rather than an <img src> link.
export function useImageUrl(id: string): string | null {
  const blob = useQuery({ queryKey: ["parts", "image", id], queryFn: () => fetchPartImage(id), staleTime: Infinity, enabled: id !== "" }).data;
  // ponytail: the local copy lives as long as the page; the query keeps one blob per picture, so nothing piles up.
  return useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
}

const hoverButton =
  "inline-grid min-h-(--control-sm) cursor-pointer place-items-center rounded-(--radius-md) border-0 bg-(--bg-surface) px-3 t-footnote font-semibold text-(--text-primary) shadow-e1";

function Thumb({ id, n, onReplace, onRemove }: { id: string; n: number; onReplace: () => void; onRemove: () => void }): ReactElement {
  const src = useImageUrl(id);
  return (
    <li className="group relative aspect-square overflow-hidden rounded-(--radius-lg) border border-(--border-subtle) bg-(--bg-sunken)">
      {src ? <img src={src} alt={`Picture ${n}`} className="size-full object-cover" /> : <Skeleton className="size-full" />}
      <div className="absolute inset-x-0 bottom-0 flex justify-center gap-2 bg-(--bg-inverse)/50 p-2 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
        <button type="button" aria-label={`Replace picture ${n}`} onClick={onReplace} className={hoverButton}>
          Replace
        </button>
        <button type="button" aria-label={`Remove picture ${n}`} onClick={onRemove} className={hoverButton}>
          Remove
        </button>
      </div>
    </li>
  );
}

interface Props {
  ids: string[];
  onChange: (ids: string[]) => void;
}

export function ImagesCard({ ids, onChange }: Props): ReactElement {
  const input = useRef<HTMLInputElement>(null);
  const replacing = useRef<number | null>(null);
  const [busy, setBusy] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [over, setOver] = useState(false);

  const take = async (files: File[]): Promise<void> => {
    const at = replacing.current;
    replacing.current = null;
    setProblem(null);
    let next = [...ids];
    const room = at === null ? MAX_IMAGES - ids.length : 1;
    if (files.length > room) setProblem(`You can add ${room} more ${room === 1 ? "picture" : "pictures"}. The rest were skipped.`);
    setBusy((n) => n + 1);
    for (const file of files.slice(0, Math.max(room, 0))) {
      if (!isPicture(file)) {
        setProblem(`${file.name} isn't a JPG, PNG or WebP picture.`);
        continue;
      }
      try {
        const small = await compressImage(file);
        if (small.size > MAX_BYTES) throw new Error("too large");
        const { id } = await uploadPartImage(small, file.name.replace(/\.\w+$/, "") + ".jpg");
        next = at === null ? [...next, id] : next.map((x, i) => (i === at ? id : x));
        onChange(next);
      } catch {
        setProblem(`Couldn't add ${file.name}. Check your connection and try again.`);
      }
    }
    setBusy((n) => n - 1);
  };

  const pick = (at: number | null): void => {
    replacing.current = at;
    input.current?.click();
  };
  const drop = (e: DragEvent<HTMLElement>): void => {
    e.preventDefault();
    setOver(false);
    void take([...e.dataTransfer.files]);
  };
  const full = ids.length >= MAX_IMAGES;

  return (
    <FormCard title="Images" hint={`Up to ${MAX_IMAGES} pictures. They are made smaller for you.`}>
      {problem ? <Alert bare message={problem} /> : null}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose pictures"
        onChange={(e) => {
          void take([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
      {full ? null : (
        <button
          type="button"
          onClick={() => pick(null)}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={drop}
          aria-busy={busy > 0}
          className={`flex min-h-32 w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-(--radius-lg) border-2 border-dashed bg-transparent p-4 font-[inherit] text-(--text-secondary) ${over ? "border-(--text-brand) bg-(--bg-hover)" : "border-(--border-strong)"}`}
        >
          <Icon name="upload" size={24} />
          <span className="t-callout font-semibold text-(--text-primary)">{busy > 0 ? "Adding…" : "Add pictures"}</span>
          <span className="t-footnote">Drop them here or choose from your device. JPG, PNG or WebP.</span>
        </button>
      )}
      {ids.length > 0 ? (
        <ul className="m-0 grid list-none grid-cols-3 gap-3 p-0">
          {ids.map((id, i) => (
            <Thumb key={id} id={id} n={i + 1} onReplace={() => pick(i)} onRemove={() => onChange(ids.filter((x) => x !== id))} />
          ))}
        </ul>
      ) : null}
    </FormCard>
  );
}
