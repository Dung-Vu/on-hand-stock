import { useEffect, useRef, useState } from 'react';
import { onTick } from '../HeaderScene.ticker';
import film from './gia-dinh.mp4';
import still from './gia-dinh-tinh.avif';
import { placeScene } from './layout';
import { createPlate } from './videoPlate';
import styles from './FamilyScene.module.css';

/** Nhịp chung nghỉ (tab ẩn, lâu không ai dùng) thì không còn gọi nữa: quá chừng này là dừng phim theo. */
const SILENCE_MS = 400;

/** Cả nhà gói và nấu bánh chưng, bám góc trái dưới. Chỉ để ngắm: không bắt chuột, không đọc thành tiếng. */
export function FamilyScene() {
  const ref = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<'still' | 'live'>('still');
  const [near, setNear] = useState(false);

  useEffect(() => (ref.current ? placeScene(ref.current) : undefined), []);

  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const canvas = document.createElement('canvas');
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.loop = true;
    let visible = false;
    let blocked = false;
    let shown = false;
    let silence = 0;
    let plate: ReturnType<typeof createPlate> = null;

    const giveUp = () => {
      blocked = true;
      video.pause();
      setMode('still');
    };
    video.addEventListener('error', giveUp);
    canvas.addEventListener('webglcontextlost', giveUp);

    // Máy đặt giảm chuyển động thì nhịp chung không chạy: phim không bao giờ tải, ảnh tĩnh ở lại.
    const stop = onTick(() => {
      if (!visible || blocked) return;
      window.clearTimeout(silence);
      silence = window.setTimeout(() => video.pause(), SILENCE_MS);
      if (!video.src) {
        plate = createPlate(canvas);
        if (!plate) return giveUp();
        video.src = film;
      }
      if (video.paused) {
        // Dừng phim giữa lúc đang gọi chạy cũng báo lỗi, nhưng đó không phải bị chặn.
        video.play().catch((error: unknown) => {
          if (error instanceof DOMException && error.name === 'NotAllowedError') giveUp();
        });
      }
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      plate?.draw(video);
      if (shown) return;
      shown = true;
      box.append(canvas);
      setMode('live');
    });

    // Chưa có chỗ hoặc chưa cuộn tới thì khỏi tải; khuất thì ngừng.
    const watcher = new IntersectionObserver(
      ([entry]) => {
        visible = entry?.isIntersecting ?? false;
        if (visible) setNear(true);
        else video.pause();
      },
      { rootMargin: '160px' },
    );
    watcher.observe(box);

    return () => {
      stop();
      watcher.disconnect();
      window.clearTimeout(silence);
      video.removeEventListener('error', giveUp);
      canvas.removeEventListener('webglcontextlost', giveUp);
      video.pause();
      video.removeAttribute('src');
      video.load();
      plate?.destroy();
      canvas.remove();
    };
  }, []);

  return (
    <div ref={ref} className={styles.scene} data-mode={mode} data-fit="none" aria-hidden="true" data-print="hide">
      {near ? <img src={still} alt="" draggable={false} /> : null}
    </div>
  );
}
