import {useEffect, useRef} from "react";
import {createPortal} from "react-dom";
import {canScroll, sheetViewport} from "../../utils/sheetViewport.js";
import Icon from "./Icon.jsx";

const DRAG_START = 6; // 이만큼 움직이면 끌기로 봄

// target부터 시트까지 올라가며 이 방향으로 스크롤될 수 있는 곳이 있는지
const scrollableFrom = (target, root, dx, dy) => {
  for (let node = target; node && node !== root; node = node.parentElement) {
    if (canScroll(node, dx, dy)) return true;
  }
  return false;
};

// 아래에서 올라오는 시트 (PC에서는 가운데 창). 거래 추가·수정 폼을 목록을 밀어내지 않고 띄운다.
// props : open, title, onClose, children
function Sheet({open, title, onClose, children}) {
  const backdropRef = useRef(null);

  // 폰 키패드: 화면(레이아웃)은 그대로이고 보이는 영역만 줄어듦.
  // 어두운 배경은 화면 전체를 덮은 채로 두고, 시트 아래쪽에 키패드 높이만큼 흰 여백을 둬서
  // 시트가 키패드 바로 위까지 올라오고 반투명 키패드 뒤도 흰색으로 이어지게 함
  useEffect(() => {
    const vv = window.visualViewport;
    if (!open || !vv) return undefined;
    let width = vv.width;
    let fullHeight = Math.max(window.innerHeight, vv.height);
    let wasOpen = false;
    const sync = () => {
      const el = backdropRef.current;
      if (!el) return;
      // 화면을 돌리면 기준 높이를 다시 잡음
      if (Math.abs(vv.width - width) > 1) {
        width = vv.width;
        fullHeight = 0;
      }
      fullHeight = Math.max(fullHeight, window.innerHeight, vv.height);
      const {open : keyboard, covered, top} = sheetViewport({
        fullHeight, layoutHeight : el.offsetHeight, height : vv.height, offsetTop : vv.offsetTop,
      });
      el.style.setProperty('--sheet-kb', `${covered}px`);
      el.style.setProperty('--sheet-top', `${top}px`);
      el.classList.toggle('has-keyboard', keyboard);
      // 키패드가 뜨는 순간에만 입력칸을 보이게 함 (움직일 때마다 하면 직접 스크롤한 위치가 되돌아감)
      const active = document.activeElement;
      if (keyboard && !wasOpen && active && el.contains(active) && active.matches('input, select, textarea')) {
        active.scrollIntoView({block : 'nearest'});
      }
      wasOpen = keyboard;
    };
    sync();
    vv.addEventListener('resize', sync);
    vv.addEventListener('scroll', sync);
    return () => {
      vv.removeEventListener('resize', sync);
      vv.removeEventListener('scroll', sync);
    };
  }, [open]);

  // 열려 있는 동안 뒤 화면 고정. iOS는 overflow: hidden만으로는 키패드가 떠 있을 때 뒤 화면이 끌려가서 위치째 고정
  useEffect(() => {
    if (!open) return undefined;
    const {style} = document.body;
    const prev = {position : style.position, top : style.top, width : style.width, overflow : style.overflow};
    const scrollY = window.scrollY;
    Object.assign(style, {position : 'fixed', top : `-${scrollY}px`, width : '100%', overflow : 'hidden'});
    return () => {
      Object.assign(style, prev);
      window.scrollTo(0, scrollY);
    };
  }, [open]);

  // 시트 안에서 스크롤될 곳이 없는 끌기는 막아 뒤 화면이 움직이지 않게 함.
  // 키패드가 떠 있을 때 위아래로 끌면 키패드를 내려 가려진 항목을 보여 줌
  useEffect(() => {
    const el = backdropRef.current;
    if (!open || !el) return undefined;
    let start = null;
    let blocked = null; // 이번 끌기를 막을지. null = 아직 안 정함
    const onStart = (e) => {
      start = e.touches.length === 1 ? {x : e.touches[0].clientX, y : e.touches[0].clientY} : null;
      blocked = null;
    };
    const onMove = (e) => {
      if (!start || e.touches.length !== 1) return;
      if (blocked == null) {
        const dx = e.touches[0].clientX - start.x;
        const dy = e.touches[0].clientY - start.y;
        if (Math.max(Math.abs(dx), Math.abs(dy)) < DRAG_START) return; // 누르다 살짝 흔들린 것은 탭으로 둠
        const active = document.activeElement;
        const vertical = Math.abs(dy) >= Math.abs(dx);
        if (vertical && el.classList.contains('has-keyboard') && active && el.contains(active)) {
          active.blur();
          blocked = true;
        } else {
          blocked = !(!vertical && e.target === active) && !scrollableFrom(e.target, el, dx, dy);
        }
      }
      if (blocked && e.cancelable) e.preventDefault();
    };
    el.addEventListener('touchstart', onStart, {passive : true});
    el.addEventListener('touchmove', onMove, {passive : false});
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
    };
  }, [open]);

  // Esc로 닫기
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div ref={backdropRef} className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grabber" aria-hidden="true"/>
        <div className="sheet-header">
          <h2 className="sheet-title">{title}</h2>
          <button type="button" className="icon-btn" aria-label="닫기" onClick={onClose}><Icon name="close" size={20}/></button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>,
    document.body
  );
}

export default Sheet;
