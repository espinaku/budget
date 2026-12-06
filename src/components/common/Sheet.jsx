import {useEffect, useRef} from "react";
import {createPortal} from "react-dom";
import Icon from "./Icon.jsx";

// 아래에서 올라오는 시트 (PC에서는 가운데 창). 거래 추가·수정 폼을 목록을 밀어내지 않고 띄운다.
// props : open, title, onClose, children
function Sheet({open, title, onClose, children}) {
  const backdropRef = useRef(null);

  // 폰 키패드: 화면(레이아웃)은 그대로인데 보이는 영역만 줄어 고정 시트가 키패드 뒤로 가거나 위로 튐.
  // 보이는 영역(visualViewport)에 시트 영역을 맞추고, 입력칸이 가려지면 시트 안에서 스크롤
  useEffect(() => {
    const vv = window.visualViewport;
    if (!open || !vv) return undefined;
    const sync = () => {
      const el = backdropRef.current;
      if (!el) return;
      el.style.top = `${vv.offsetTop}px`;
      el.style.height = `${vv.height}px`;
      const active = document.activeElement;
      if (active && el.contains(active) && active.matches('input, select, textarea')) {
        active.scrollIntoView({block : 'nearest'});
      }
    };
    sync();
    vv.addEventListener('resize', sync);
    vv.addEventListener('scroll', sync);
    return () => {
      vv.removeEventListener('resize', sync);
      vv.removeEventListener('scroll', sync);
    };
  }, [open]);

  // 열려 있는 동안 뒤 화면 스크롤 잠금 + Esc로 닫기
  useEffect(() => {
    if (!open) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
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
