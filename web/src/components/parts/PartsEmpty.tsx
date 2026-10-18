import type { ReactElement } from "react";
import { importFields } from "../../lib/partColumns";
import { downloadTemplate } from "../../lib/partImport";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { EmptyState } from "../ui/EmptyState";

interface PartsEmptyProps {
  canManage: boolean;
  desktop: boolean;
  onUpload: () => void;
  onAdd: () => void;
}

// Shown when there are no parts at all: the way in is the Excel sheet the shop already keeps.
export function PartsEmpty({ canManage, desktop, onUpload, onAdd }: PartsEmptyProps): ReactElement {
  if (!canManage) {
    return (
      <Card className="mt-6">
        <EmptyState icon="parts" title="No parts yet" text="A manager will add the parts. They will show up here." />
      </Card>
    );
  }
  return (
    <>
      <Card className="mt-6">
        <EmptyState
          icon="parts"
          title="Add your parts"
          text="Upload the Excel sheet you already keep to add every part at once, or add them one by one. Each part gets a code and a barcode label to print."
          primary={
            desktop ? (
              <Button size="lg" icon="upload" onClick={onUpload}>
                Upload Excel sheet
              </Button>
            ) : null
          }
          secondary={
            <Button size="lg" variant="secondary" icon="plus" onClick={onAdd}>
              Add one part
            </Button>
          }
        />
        {desktop ? null : <p className="m-0 px-6 pb-6 text-center t-body text-(--text-secondary)">Upload from a computer</p>}
      </Card>
      {desktop ? <SheetNeeds /> : null}
    </>
  );
}

function SheetNeeds(): ReactElement {
  return (
    <Card as="section" aria-labelledby="needs-title" className="mt-6 overflow-hidden">
      <header className="flex items-center justify-between gap-3 px-5 pt-4 pb-2">
        <h2 id="needs-title" className="m-0 t-h3">
          What the Excel sheet needs
        </h2>
        <Button variant="tertiary" size="sm" icon="download" onClick={() => void downloadTemplate()}>
          Download template
        </Button>
      </header>
      <table className="w-full border-collapse">
        <caption className="sr-only">Columns the Excel sheet can have</caption>
        <thead>
          <tr>
            {["Column", "Rule", "Example"].map((h) => (
              <th key={h} scope="col" className="border-y border-(--border-subtle) bg-(--bg-canvas) px-5 py-2 text-left t-small-medium font-medium text-(--text-secondary)">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {importFields().map((f) => (
            <tr key={f.key} className="border-b border-(--border-subtle) last:border-b-0">
              <th scope="row" className="px-5 py-3 text-left t-body-medium">
                {f.label}
              </th>
              <td className="px-5 py-3 t-body">
                {f.required ? <Badge tone="brand">{f.rule}</Badge> : <span className="text-(--text-secondary)">{f.rule}</span>}
              </td>
              <td className="px-5 py-3 t-caption t-mono text-(--text-secondary)">{f.example}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="m-0 border-t border-(--border-subtle) px-5 py-3 t-small-medium text-(--text-secondary)">
        Column names can differ: you match them to these fields after uploading. .xlsx, .xls and .csv up to 10 MB.
      </p>
    </Card>
  );
}
