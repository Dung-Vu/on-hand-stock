import { useEffect, useRef, useState } from 'react';
import { onTick } from '../HeaderScene.ticker';
import { SHEET } from './actor';
import still from './gia-dinh-tinh.avif';
import sheet from './gia-dinh.avif';
import { placeScene } from './layout';
import { SCENE, createScene } from './scene';
import { createStage } from './stage';
import styles from './FamilyScene.module.css';

/** Khoảnh khắc đẹp để đứng yên khi máy đặt giảm chuyển động. */
const STILL_AT = 4.35;
/** Nhịp chung báo lặng ở giây 60 và nghỉ hẳn ở giây 125: cả nhà chậm dần rồi ngừng tay ngay trước đó. */
const TIRED_AFTER = 48;
const EASE_OUT = 12;
const EASE_IN = 1.6;

/** Cả nhà gói và nấu bánh chưng, bám góc trái dưới. Chỉ để ngắm: không bắt chuột, không đọc thành tiếng. */
export function FamilyScene() {
  const ref = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<'wait' | 'live' | 'still'>('wait');

  useEffect(() => (ref.current ? placeScene(ref.current) : undefined), []);

  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const canvas = document.createElement('canvas');
    const image = new Image();
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const cleanups: (() => void)[] = [];
    let started = false;
    let visible = false;
    let gone = false;

    const start = async () => {
      image.fetchPriority = 'low';
      image.src = sheet;
      await image.decode();
      if (gone) return;
      const stage = createStage(canvas, image, SHEET, SCENE);
      if (!stage) throw new Error('WebGL2');
      const frame = createScene();
      let time = STILL_AT;
      let energy = 1;
      let calmFor = 0;
      const paint = () => (reduced.matches ? frame(stage, STILL_AT, 1) : frame(stage, time, energy));
      const fit = new ResizeObserver(() => {
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        if (!canvas.clientWidth) return;
        stage.resize(Math.round(canvas.clientWidth * ratio), Math.round(canvas.clientHeight * ratio));
        paint();
      });
      canvas.addEventListener('webglcontextlost', () => {
        if (!gone) setMode('still');
      });
      box.append(canvas);
      fit.observe(canvas);
      reduced.addEventListener('change', paint);
      const stop = onTick(({ step, calm }) => {
        if (!visible) return;
        calmFor = calm ? calmFor + step : 0;
        const target = calmFor > TIRED_AFTER ? 0 : 1;
        energy += Math.min(Math.max(target - energy, -step / EASE_OUT), step / EASE_IN);
        time += step;
        paint();
      });
      cleanups.push(stop, () => fit.disconnect(), () => reduced.removeEventListener('change', paint), stage.destroy);
      setMode('live');
    };

    // Chưa có chỗ hoặc chưa cuộn tới thì khỏi tải; khuất thì ngừng vẽ.
    const watcher = new IntersectionObserver(
      ([entry]) => {
        visible = entry?.isIntersecting ?? false;
        if (!visible || started) return;
        started = true;
        start().catch(() => {
          if (!gone) setMode('still');
        });
      },
      { rootMargin: '160px' },
    );
    watcher.observe(box);
    return () => {
      gone = true;
      watcher.disconnect();
      for (const cleanup of cleanups) cleanup();
      canvas.remove();
    };
  }, []);

  return (
    <div ref={ref} className={styles.scene} data-mode={mode} data-fit="none" aria-hidden="true" data-print="hide">
      {mode === 'still' ? <img src={still} alt="" draggable={false} /> : null}
    </div>
  );
}
