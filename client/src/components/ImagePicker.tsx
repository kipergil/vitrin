import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { uploadImage } from '@/lib/hooks';
import { errorMessage } from '@/lib/queryClient';
import { cn, imageUrl } from '@/lib/utils';

export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif';

/** Picks, uploads and previews one image (a cover or an avatar). Reports the new file id, or null when removed. */
export function ImagePicker({
  value,
  onChange,
  label,
  shape = 'wide',
}: {
  value: string | null;
  onChange: (fileId: string | null) => void;
  label: string;
  shape?: 'wide' | 'round';
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      onChange(await uploadImage(file));
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div className="flex items-center gap-4">
      <button
        type="button"
        onClick={() => input.current?.click()}
        aria-label={value ? `Replace ${label}` : `Upload ${label}`}
        className={cn(
          'pressable relative grid shrink-0 place-items-center overflow-hidden border border-dashed border-input bg-muted text-muted-foreground hover:border-foreground/40',
          shape === 'round' ? 'h-20 w-20 rounded-full' : 'aspect-[16/10] w-44 rounded-md',
        )}
      >
        {value ? <img src={imageUrl(value, 'thumb')} alt="" className="h-full w-full object-cover" /> : <ImagePlus className="h-5 w-5" aria-hidden />}
        {busy && (
          <span className="absolute inset-0 grid place-items-center bg-background/70">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          </span>
        )}
      </button>
      <div className="space-y-2">
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()} disabled={busy}>
            {value ? 'Replace' : 'Upload'}
          </Button>
          {value && (
            <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)} disabled={busy}>
              <Trash2 /> Remove
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">PNG, JPEG, WebP or GIF, up to 4 MB.</p>
      </div>
      <input ref={input} type="file" accept={IMAGE_ACCEPT} className="sr-only" tabIndex={-1} onChange={(e) => pick(e.target.files?.[0])} />
    </div>
  );
}
