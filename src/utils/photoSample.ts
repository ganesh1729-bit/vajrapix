import { exhibits, poster, type Exhibit } from '../config/showcase';
import { useWorkspaceStore } from '../store/useWorkspaceStore';
import { injectTextChunks } from './sampleImage';

export async function loadPhoto(id: Exhibit) {
  const { page, revision, navigate, loadImageBuffer, setError } = useWorkspaceStore.getState();
  const current = () => {
    const state = useWorkspaceStore.getState();
    return state.page === page && state.revision === revision && !state.isLoading;
  };
  try {
    const photo = new Image();
    photo.src = poster(id);
    await photo.decode();
    const canvas = document.createElement('canvas');
    canvas.width = photo.naturalWidth;
    canvas.height = photo.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error();
    ctx.drawImage(photo, 0, 0);
    if (id === 'forensics') {
      // Repeat the neon sign exactly, so the copy-move scan has a known positive.
      ctx.drawImage(canvas, 330, 269, 92, 116, 736, 269, 92, 116);
    }
    const png = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(blob => blob ? resolve(blob) : reject(), 'image/png'));
    const bytes = await png.arrayBuffer();
    const tagged = id === 'inspector' || id === 'sanitizer';
    const buffer = tagged ? injectTextChunks(new Uint8Array(bytes), [
      ['Author', 'Demo photographer'], ['GPS', '40.75 N, 73.98 W (fictional demo location)'],
      ['Software', 'Vajrapix sample editor'], ['Comment', 'Synthetic privacy tags for practice'],
    ]) : bytes;
    if (!current()) return;
    navigate(id);
    await loadImageBuffer(buffer, exhibits[id][0] + '-demo.png', 'image/png');
  } catch {
    if (current()) setError('Could not prepare the sample. Reload the page or choose a local image.');
  }
}
