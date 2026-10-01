import { useState, type ReactElement } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { openPdfTab, showPdf, type HttpError, type PdfTab } from "../../lib/http";
import { fetchLabels, labelRequest, type LabelChoice, type LabelSize } from "../../lib/labels";
import { partsListOptions } from "../../lib/parts";
import { Banner, PrimaryButton, Spinner } from "../Buttons";
import { Sheet } from "../Sheet";

interface Props {
  selected: string[];
  preset: LabelChoice;
  onClose: () => void;
}

const SIZES: Array<{ value: LabelSize; label: string }> = [
  { value: "thermal", label: "Thermal roll 50 x 25 mm" },
  { value: "a4", label: "A4 sheet, 24 per page" },
];

function Option({
  name,
  checked,
  disabled,
  label,
  onChange,
}: {
  name: string;
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: () => void;
}): ReactElement {
  return (
    <label
      className={`flex min-h-[44px] items-center gap-3 rounded-[12px] bg-well px-3.5 text-[15px] ${disabled ? "opacity-40" : "cursor-pointer"}`}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="size-4 accent-accent"
      />
      {label}
    </label>
  );
}

export function LabelDialog({ selected, preset, onClose }: Props): ReactElement {
  const client = useQueryClient();
  const [choice, setChoice] = useState<LabelChoice>(preset);
  const [size, setSize] = useState<LabelSize>("thermal");
  const [error, setError] = useState<string | null>(null);
  const unprinted = useQuery(partsListOptions({ q: "", notPrinted: true, page: 1, limit: 1 }));
  const everything = useQuery(partsListOptions({ q: "", notPrinted: false, page: 1, limit: 1 }));
  const counts: Record<LabelChoice, number | undefined> = {
    unprinted: unprinted.data?.total,
    selected: selected.length,
    all: everything.data?.total,
  };

  const print = useMutation<void, HttpError, PdfTab>({
    mutationFn: (tab) => showPdf(tab, () => fetchLabels(labelRequest(choice, size, selected))),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["parts"] });
      onClose();
    },
    onError: (err) => setError(err.message),
  });

  const count = (c: LabelChoice): string => (counts[c] === undefined ? "" : ` (${counts[c]})`);
  const nothing = counts[choice] === 0;

  return (
    <Sheet title="Print labels" onClose={onClose}>
      <div className="grid gap-5">
        {error ? <Banner text={error} /> : null}
        <fieldset className="m-0 grid gap-2 border-0 p-0">
          <legend className="mb-2 px-0.5 text-[13px] font-medium text-label-2">Which parts</legend>
          <Option
            name="which"
            checked={choice === "unprinted"}
            label={`Not printed yet${count("unprinted")}`}
            onChange={() => setChoice("unprinted")}
          />
          <Option
            name="which"
            checked={choice === "selected"}
            disabled={selected.length === 0}
            label={`Selected parts${count("selected")}`}
            onChange={() => setChoice("selected")}
          />
          <Option
            name="which"
            checked={choice === "all"}
            label={`All parts${count("all")}`}
            onChange={() => setChoice("all")}
          />
        </fieldset>
        <fieldset className="m-0 grid gap-2 border-0 p-0">
          <legend className="mb-2 px-0.5 text-[13px] font-medium text-label-2">Label size</legend>
          {SIZES.map((s) => (
            <Option
              key={s.value}
              name="size"
              checked={size === s.value}
              label={s.label}
              onChange={() => setSize(s.value)}
            />
          ))}
        </fieldset>
        <p className="m-0 text-[13px] leading-[1.4] text-label-3">
          In the print dialog choose your label printer, paper size 50 x 25 mm, scale 100%.
        </p>
        <PrimaryButton
          disabled={print.isPending || nothing}
          aria-busy={print.isPending}
          onClick={() => {
            setError(null);
            print.mutate(openPdfTab());
          }}
          className="w-full"
        >
          {print.isPending ? <Spinner /> : null}
          Print labels
        </PrimaryButton>
      </div>
    </Sheet>
  );
}
