import { Crop, ImagePlus, Trash2 } from "lucide-react";
import { useId, useRef, useState, type ChangeEvent } from "react";

import { Button } from "@/shared/components/ui/Button";
import { cn } from "@/shared/lib/cn";

interface FileUploadProps {
  label?: string;
  maxBytes?: number;
  accept?: string;
  cropSquare?: boolean;
  onFileSelect?: (file: File | null) => void;
}

export function FileUpload({
  label = "Upload image",
  maxBytes = 2 * 1024 * 1024,
  accept = "image/png,image/jpeg,image/webp",
  cropSquare = true,
  onFileSelect,
}: FileUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState<string | null>(null);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > maxBytes) {
      setError(`File exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit.`);
      return;
    }

    setError(null);
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPreviewUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    onFileSelect?.(file);
  };

  const clearFile = () => {
    setPreviewUrl(null);
    setFileName(null);
    setZoom(1);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
    onFileSelect?.(null);
  };

  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium text-text-primary">
        {label}
      </label>
      <div className="rounded-lg border border-dashed border-border-strong bg-surface p-4">
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={accept}
          onChange={handleChange}
          className="sr-only"
        />

        {previewUrl ? (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div
              className={cn(
                "overflow-hidden border border-border bg-surface-muted",
                cropSquare ? "h-24 w-24 rounded-full" : "h-24 w-40 rounded-md",
              )}
            >
              <img
                src={previewUrl}
                alt="Upload preview"
                style={{ transform: `scale(${zoom})` }}
                className="h-full w-full object-cover transition-transform"
              />
            </div>
            <div className="flex-1 space-y-2">
              <p className="truncate font-mono text-xs text-text-secondary">{fileName}</p>
              {cropSquare ? (
                <label className="flex items-center gap-2 text-xs text-text-muted">
                  <Crop className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Crop zoom</span>
                  <input
                    type="range"
                    min={1}
                    max={1.8}
                    step={0.1}
                    value={zoom}
                    onChange={(e) => setZoom(Number(e.target.value))}
                    className="accent-accent-text"
                  />
                </label>
              ) : null}
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => inputRef.current?.click()}
                >
                  Replace
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={clearFile}>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Remove
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-4 text-center">
            <span className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-full bg-surface-muted text-text-secondary">
              <ImagePlus className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="text-sm font-medium text-text-primary">
              JPG, PNG, or WebP up to {Math.round(maxBytes / (1024 * 1024))} MB
            </p>
            <p className="mt-0.5 text-xs text-text-muted">
              EXIF metadata is stripped automatically on upload.
            </p>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="mt-3"
              onClick={() => inputRef.current?.click()}
            >
              Choose file
            </Button>
          </div>
        )}
      </div>
      {error ? (
        <p role="alert" className="text-xs text-status-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
