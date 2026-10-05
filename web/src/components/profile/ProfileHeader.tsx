import { useRef, useState, type ChangeEvent, type ReactElement } from "react";
import { useAvatarUrl } from "../../hooks/useAvatarUrl";
import { checkFile, removeAvatar } from "../../lib/avatarCrop";
import { HttpError } from "../../lib/http";
import { memberSince, type Profile } from "../../lib/profile";
import { ROLE_LABEL } from "../../lib/users";
import { useToast } from "../Toast";
import { ActionMenu } from "../ui/ActionMenu";
import { Alert } from "../ui/Alert";
import { Badge } from "../ui/Badge";
import { CropDialog } from "./CropDialog";

const initials = (name: string): string =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");

// Ink banner with the logo's slanted stripes and a red glow, all CSS. It is brand chrome, hidden from screen readers.
const BANNER =
  "bg-(--bg-inverse) bg-[repeating-linear-gradient(120deg,rgb(255_255_255/0.06)_0_2px,transparent_2px_22px),radial-gradient(60%_140%_at_100%_50%,color-mix(in_srgb,var(--action-primary)_45%,transparent),transparent)]";

interface ProfileHeaderProps {
  profile: Profile;
  /** Called after the photo is saved or removed, so the page can refresh the profile. */
  onPhotoChanged: () => void;
}

export function ProfileHeader({ profile, onPhotoChanged }: ProfileHeaderProps): ReactElement {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [version, setVersion] = useState(0);
  const [picked, setPicked] = useState<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const photo = useAvatarUrl(profile.hasAvatar, version);

  const choose = (e: ChangeEvent<HTMLInputElement>): void => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const bad = checkFile(file);
    setProblem(bad);
    setPicked(bad ? null : file);
  };

  const remove = (): void => {
    setProblem(null);
    removeAvatar().then(
      () => {
        toast("Photo removed");
        onPhotoChanged();
      },
      (err: unknown) => setProblem(err instanceof HttpError ? err.message : "Couldn't remove the photo. Please try again."),
    );
  };

  const items = [
    { label: "Upload photo", icon: "upload" as const, onSelect: () => input.current?.click() },
    ...(profile.hasAvatar ? [{ label: "Remove photo", icon: "trash" as const, danger: true, onSelect: remove }] : []),
  ];

  return (
    <section aria-label="Your profile" className="rounded-(--radius-xl) border border-(--border-subtle) bg-(--bg-surface) shadow-e1">
      <div aria-hidden="true" className={`h-22 rounded-t-(--radius-xl) min-[900px]:h-30 ${BANNER}`} />
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3 px-5 pb-5">
        <div className="relative -mt-9 shrink-0 min-[900px]:-mt-12">
          <span
            role="img"
            aria-label={profile.name}
            className="grid size-18 place-items-center overflow-hidden rounded-full bg-(--bg-subtle) text-[24px] font-semibold text-(--text-primary) shadow-e1 ring-4 ring-(--bg-surface) min-[900px]:size-24 min-[900px]:text-[32px]"
          >
            {photo ? <img src={photo} alt="" className="size-full object-cover" /> : <span aria-hidden="true">{initials(profile.name)}</span>}
          </span>
          <span className="absolute right-0 bottom-0">
            <ActionMenu
              label="Change profile photo"
              icon="camera"
              items={items}
              iconClassName="size-8 rounded-full bg-(--bg-inverse)! text-(--text-inverse) hover:bg-(--bg-inverse)! ring-2 ring-(--bg-surface)"
            />
          </span>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={choose} />
        </div>
        <div className="min-w-0 flex-1 pt-3">
          <h2 className="m-0 truncate text-[20px] leading-7 font-semibold text-(--text-primary)">{profile.name}</h2>
          <p className="m-0 t-callout text-(--text-secondary)">{profile.email ?? "No email"}</p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Badge tone={profile.role === "admin" ? "brand" : "neutral"}>{ROLE_LABEL[profile.role]}</Badge>
            <span className="t-footnote text-(--text-secondary)">Member since {memberSince(profile.joinedAt)}</span>
          </div>
        </div>
      </div>
      {problem ? (
        <div className="px-5 pb-5">
          <Alert bare message={problem} />
        </div>
      ) : null}
      <CropDialog
        file={picked}
        onCancel={() => setPicked(null)}
        onSaved={() => {
          setPicked(null);
          setVersion((v) => v + 1);
          toast("Photo updated");
          onPhotoChanged();
        }}
      />
    </section>
  );
}
