import { useState } from 'react';
import { Button } from '@/components/ui/button';
export function PhotoInput({ onChange }: { onChange: (photo?: string | null) => void }) {
  const [message, info] = useState(''),
    [busy, setBusy] = useState(false);
  return (
    <label>
      Optional photo · JPEG or PNG, up to 5 MB
      <input
        type="file"
        accept="image/jpeg,image/png"
        disabled={busy}
        onChange={async (e) => {
          const input = e.currentTarget,
            file = input.files?.[0];
          onChange();
          info('');
          if (!file) return;
          setBusy(true);
          onChange(null);
          try {
            if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024)
              throw Error();
            const image = await createImageBitmap(file);
            const scale = Math.min(1, 860 / Math.max(image.width, image.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(image.width * scale));
            canvas.height = Math.max(1, Math.round(image.height * scale));
            canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
            image.close();
            const photo = canvas.toDataURL('image/jpeg', 0.68);
            if (photo.length > 400000) throw Error();
            onChange(photo);
            info('Photo attached. Check that it is safe to share.');
          } catch {
            input.value = '';
            onChange();
            info('Photo could not be attached. Choose a smaller image or send without a photo.');
          } finally {
            setBusy(false);
          }
        }}
      />
      <span role="status">{busy ? 'Preparing photo…' : message}</span>
    </label>
  );
}
export function Photo({ url, practicePhoto }: { url?: string; practicePhoto?: string }) {
  const [visible, toggle] = useState(false),
    [failed, fail] = useState(false);
  return (
    <div>
      <Button variant="outline" onClick={() => toggle(!visible)}>
        {visible ? 'Hide' : 'View'} photo
      </Button>
      {visible &&
        (failed ? (
          <p>Could not load the photo.</p>
        ) : (
          <img
            className="mt-2 max-h-80 rounded-xl"
            src={practicePhoto ?? url}
            alt="Incident attachment"
            onError={() => fail(true)}
          />
        ))}
    </div>
  );
}
