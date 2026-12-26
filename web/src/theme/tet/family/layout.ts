/** Dưới mức này cột nhóm hàng đã ẩn: cảnh nằm trong dòng trang, CSS lo hết. */
const WIDE = window.matchMedia('(min-width: 821px)');
/** Rộng / cao của cảnh, khớp SCENE và aspect-ratio trong CSS. */
const RATIO = 1000 / 1010;
const MAX_WIDTH = 372;
/** Nhỏ hơn thế thì mặt người không còn đọc được: thà không hiện. */
const MIN_HEIGHT = 170;
/** Thu nhỏ tới mức này mà đủ chỗ cho cả danh sách thì danh sách khỏi phải cuộn. */
const SHRINK = 0.8;
const EDGE_GAP = 14;
const LIST_GAP = 10;
/** Danh sách dài được giữ ít nhất nửa chỗ còn lại dưới header. */
const LIST_SHARE = 0.5;
/** Khớp TOP_UNDER_BAR ở CategoryRail. */
const RAIL_TOP = 72;

/**
 * Chia chỗ cột trái: tranh bám đáy màn hình, danh sách nhóm nằm trọn phía trên.
 * Danh sách dài thì tranh thu nhỏ trước, vẫn thiếu chỗ thì danh sách cuộn riêng.
 */
export function placeScene(scene: HTMLElement): () => void {
  const body = scene.parentElement;
  const rail = body?.querySelector<HTMLElement>('aside');
  const card = body?.querySelector<HTMLElement>('main');
  if (!body || !rail || !card) return () => {};

  let sceneTop = 0;
  let railStart = 0;
  let shownRoom = -1;
  let listHeight = 0;

  const release = () => {
    shownRoom = -1;
    rail.style.maxHeight = '';
    rail.removeAttribute('data-scroll');
  };

  /** Cuộn trang thì header trôi đi, danh sách được cao thêm. Chỉ tính bằng số đã đo sẵn. */
  const follow = () => {
    if (!sceneTop) return;
    const room = Math.round(sceneTop - LIST_GAP - Math.max(RAIL_TOP, railStart - window.scrollY));
    if (room === shownRoom) return;
    shownRoom = room;
    rail.style.maxHeight = `${room}px`;
    rail.toggleAttribute('data-scroll', listHeight > room);
  };

  const measure = () => {
    if (!WIDE.matches) {
      sceneTop = 0;
      release();
      scene.removeAttribute('style');
      scene.dataset.fit = 'flow';
      return;
    }
    railStart = body.getBoundingClientRect().top + window.scrollY;
    const viewport = window.innerHeight;
    const edge = card.getBoundingClientRect().left;
    const room = viewport - railStart - LIST_GAP;
    listHeight = [...rail.children].reduce(
      (low, child) => Math.max(low, (child as HTMLElement).offsetTop + (child as HTMLElement).offsetHeight),
      0,
    );
    const full = Math.min(edge - EDGE_GAP, MAX_WIDTH) / RATIO;
    const beside = room - listHeight;
    const height = beside >= full * SHRINK ? Math.min(full, beside) : Math.min(full, room * LIST_SHARE);
    if (height < MIN_HEIGHT) {
      sceneTop = 0;
      release();
      scene.dataset.fit = 'none';
      return;
    }
    const width = height * RATIO;
    scene.dataset.fit = 'corner';
    scene.style.width = `${Math.round(width)}px`;
    scene.style.left = `${Math.round((edge - EDGE_GAP - width) / 2)}px`;
    sceneTop = viewport - height;
    shownRoom = -1;
    follow();
  };

  const observer = new ResizeObserver(measure);
  observer.observe(document.body);
  observer.observe(card);
  window.addEventListener('resize', measure);
  window.addEventListener('scroll', follow, { passive: true });
  measure();
  return () => {
    observer.disconnect();
    window.removeEventListener('resize', measure);
    window.removeEventListener('scroll', follow);
    release();
  };
}
