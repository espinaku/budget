import {useEffect} from "react";
import {createPortal} from "react-dom";
import Icon from "./Icon.jsx";

// 아래에서 올라오는 시트 (PC에서는 가운데 창). 거래 추가·수정 폼을 목록을 밀어내지 않고 띄운다.
// props : open, title, onClose, children
function Sheet({open, title, onClose, children}) {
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
    <div className="sheet-backdrop" onClick={onClose}>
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
